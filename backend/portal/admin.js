"use strict";
const titleCase = value => value.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[-_]/g," ")
    .replace(/^./, char => char.toUpperCase());
const resultStatus = value => ({ OK:"Finished", DNS:"Did not start", DNF:"Did not finish", DSQ:"Disqualified" })[value] || value;
const isEventSport = sport => ["Aquatics","Athletics"].includes(sport);
const toIST = value => new Date(Date.parse(value) + 330 * 60000).toISOString().slice(0, 16);
const timezoneDate = value => value + ":00+05:30";
let adminSettings, registries = [], ruleVersions = [], competitionList = [], importState = null;
function optional(input) { input.required = false; return input; }
function values(list) { return list.map(value => [value, titleCase(value)]); }
function checkbox(parent, label, checked = false) {
    const wrap = el("label", label), control = el("input");
    control.type = "checkbox"; control.checked = checked; wrap.prepend(control); parent.append(wrap);
    return control;
}
function textArea(parent, label, value) {
    const wrap = el("label", label), control = el("textarea");
    control.rows = 3; control.value = value; wrap.append(control); parent.append(wrap);
    return control;
}
function labeledForm(parent, title, caption, operation) {
    const form = el("form");
    if (title) form.append(el("h3", title));
    parent.append(form);
    return {
        form,
        finish() {
            submit(form, caption);
            form.onsubmit = async event => {
                event.preventDefault();
                const trigger = form.querySelector('button[type="submit"]');
                if (trigger.disabled) return;
                trigger.disabled = true;
                try { await operation(form, Object.fromEntries(new FormData(form))); }
                catch (err) { showError(err); }
                finally { trigger.disabled = false; }
            };
        },
    };
}
const ruleOptions = {
    ties: ["draw","overtime","shootout","extra-shootout"], clock: ["off","up","down"],
    decidingMode: ["tiebreak","advantage","match-tiebreak"], tiebreak: ["draw","super-over"],
    measure: ["time","distance","height","position"],
};
const ruleLabels = {
    periods:"Regulation periods", duration:"Period duration (seconds)", extraPeriods:"Extra periods",
    extraDuration:"Extra-period duration (seconds)", shootoutKicks:"Initial shootout kicks per side",
    bestOf:"Best of", target:"Regular game or set target", decidingTarget:"Deciding game or set target",
    margin:"Winning margin", cap:"Point cap (0 for no cap)", clock:"Match clock", ties:"Tie handling",
    overs:"Overs per innings", teamSize:"Team size", wickets:"Wicket limit", superOvers:"Maximum super overs",
    widePenalty:"Wide penalty runs", noBallPenalty:"No-ball penalty runs", qualifiers:"Qualifying places",
    medals:"Medal places", distance:"Distance (metres)", event:"Event or stroke", unit:"Measurement unit",
};
function ruleFields(parent, model, sport) {
    parent.replaceChildren();
    const inputs = Object.entries(model).map(([key, value]) => {
        const label = ruleLabels[key] || titleCase(key);
        const list = key === "ties" && isEventSport(sport) ? ["shared","official"] :
            key === "ties" && sport === "Basketball" ? ["draw","overtime"] : ruleOptions[key];
        let control;
        if (typeof value === "boolean") control = checkbox(parent, label, value);
        else if (list) { control = options(parent, label, key, values(list)); control.value = value; }
        else control = field(parent,key,label,typeof value === "number" ? "number" : "text",String(value));
        if (control.type === "number") control.step = "1";
        return [key, value, control];
    });
    return () => Object.fromEntries(inputs.map(([key, old, control]) => [key, typeof old === "number" ? Number(control.value) :
        typeof old === "boolean" ? control.checked : control.value]));
}
function officialForm(parent, match, caption, busy, action) {
    const detail = el("details");
    detail.append(el("summary", caption));
    const form = el("form");
    const source = match.result?.rankings || match.sportState.rankings;
    let read;
    if (source) {
        const rows = match.participants.map((participant, entrant) => {
            const previous = source.find(row => row.entrant === entrant);
            const box = el("fieldset"); box.append(el("legend", participant.name + " · " + participant.institution));
            const finish = options(box,"Finish status","status",["OK","DNS","DNF","DSQ"].map(item=>[item,resultStatus(item)]));
            finish.value = previous?.status || "OK";
            const rank = optional(field(box,"rank","Official place","number",previous?.rank || ""));
            const value = optional(field(box,"value","Measurement (" + match.rules.unit + ")","number",previous?.value ?? ""));
            value.step = "any"; form.append(box);
            return () => ({ entrant, status: finish.value, rank: Number(rank.value), value: value.value ? Number(value.value) : undefined });
        });
        read = () => ({ kind:"event", rankings:rows.map(f=>f()) });
    } else {
        const winner = options(form,"Official outcome","outcome",[["A",match.teamA],["B",match.teamB],["draw","Draw"]]);
        winner.value = match.result?.winner || (match.result?.kind === "draw" ? "draw" : "A");
        read = () => winner.value === "draw" ? { kind:"draw" } : { kind:"winner", winner:winner.value };
    }
    const reason = field(form,"reason","Referee decision or correction reason");
    submit(form, caption); form.querySelector("button").disabled = busy;
    form.onsubmit = event => {
        event.preventDefault();
        if (confirm("Apply this result with the recorded reason?")) queue(action, { result:read(), reason:reason.value });
    };
    detail.append(form); parent.append(detail);
}
const correctionActions = ["POINT","DELIVERY","CLOCK_SET","MARK","KICK","STOPPAGE","BATTING_FIRST","REVISE_TARGET","RANK_OVERRIDE"];
function replacementFields(parent, match, entry) {
    parent.replaceChildren();
    const original = entry.data || {};
    const action = entry.action.slice(6);
    const read = [];
    const selection = (key,label,list,fallback) => {
        const element = options(parent,label,key,list); element.value = original[key] ?? fallback;
        read.push(() => [key, element.value || undefined]);
    };
    const number = (key,label,fallback) => {
        const element = field(parent,key,label,"number",original[key] ?? fallback); element.step = "any";
        if (fallback === "") element.required = false;
        read.push(() => [key, element.value === "" ? undefined : Number(element.value)]);
    };
    const sides = [["A",match.teamA || "Side A"],["B",match.teamB || "Side B"]];
    if (["POINT","KICK","BATTING_FIRST"].includes(action)) selection("team","Side",sides,"A");
    if (action === "POINT" && match.sport === "Basketball") number("delta","Points",1);
    if (action === "DELIVERY") {
        selection("kind","Delivery type",values(["legal","wide","no-ball","penalty"]),"legal");
        number("bat","Runs off bat",0); number("extras","Additional extras",0); number("penalty","Penalty runs",0);
        selection("extraType","Extra type",[["","None"],...values(["bye","leg-bye"])],"");
        selection("dismissal","Dismissal",[["","None"],...values(["bowled","caught","lbw","stumped","hit-wicket","run-out","obstructing","hit-ball-twice"])],"");
    }
    if (action === "KICK") {
        const scored = checkbox(parent,"Successful kick",original.scored === true);
        read.push(() => ["scored",scored.checked]);
    }
    if (["CLOCK_SET","STOPPAGE"].includes(action)) number("seconds","Seconds",0);
    if (["MARK","RANK_OVERRIDE"].includes(action)) {
        const entrant = options(parent,"Entrant","entrant",match.participants.map((item,i)=>[String(i),item.name]));
        entrant.value = original.entrant;
        read.push(() => ["entrant",Number(entrant.value)]);
        if (action === "MARK") { selection("status","Finish status",["OK","DNS","DNF","DSQ"].map(item=>[item,resultStatus(item)]),"OK"); number("value","Measurement",""); }
        else number("position","Official position","");
    }
    if (action === "REVISE_TARGET") { number("target","Target"); number("overs","Overs",""); }
    if (original.reason) read.push(() => ["reason",original.reason]);
    return () => Object.fromEntries(read.map(fn => fn()));
}
function readableAction(entry) {
    const d = entry.data || {};
    return [titleCase(entry.action.replace(/^SCORE:/,"")), d.team && "Side " + d.team,
        d.delta !== undefined && "+" + d.delta, d.kind && titleCase(d.kind), d.bat !== undefined && d.bat + " runs",
        d.dismissal && titleCase(d.dismissal), d.status && resultStatus(d.status), entry.reason].filter(Boolean).join(" · ");
}
function historySection(parent, match, busy, allowAmend) {
    const detail = el("details");
    detail.append(el("summary","Scoring and approval history"));
    detail.ontoggle = async () => {
        if (!detail.open || detail.dataset.loaded) return;
        try {
            const history = await api("/api/matches/" + match.id + "/history");
            if (!detail.isConnected) return;
            detail.dataset.loaded = "true";
            festivalBoard.addTable(detail, ["When","Action","Score after"], history.slice().reverse().map(entry => [
                new Date(entry.at).toLocaleString("en-IN"), readableAction(entry), [entry.after?.scoreA,entry.after?.scoreB].join("–"),
            ]));
            const events = history.filter(entry => entry.action.startsWith("SCORE:") && correctionActions.includes(entry.action.slice(6)));
            if (!events.length || !allowAmend) return;
            const form = el("form");
            const selection = options(form,"Action to correct","event", events.map(entry => [entry.commandId,
                "#" + entry.revision + " " + readableAction(entry)]));
            const controls = el("div"); form.append(controls);
            let read;
            const choose = () => { read = replacementFields(controls,match,events.find(e => e.commandId === selection.value)); };
            selection.onchange = choose; choose();
            const reason = field(form,"reason","Correction reason");
            submit(form,"Apply correction"); form.querySelector("button").disabled = busy;
            form.onsubmit = event => {
                event.preventDefault();
                if (confirm("Save the correction and replay compatible following actions?"))
                    queue("AMEND",{ targetCommandId:selection.value,replacement:{ ...read(), reason:reason.value },reason:reason.value });
            };
            detail.append(form);
        } catch (err) { showError(err); }
    };
    parent.append(detail);
}
function fixtureEditor(parent, match) {
    const initial = match || {};
    const save = labeledForm(parent,match ? "Edit fixture" : "Schedule a fixture",match ? "Save fixture" : "Create fixture", async (_form,data) => {
        const draft = { title:data.title, startsAt:timezoneDate(data.startsAt), venue:data.venue, day:Number(data.day),
            category:data.category, stage:data.stage, durationMinutes:Number(data.duration), assignedScorer:data.assignedScorer || null };
        if (match) draft.expectedRevision = match.revision;
        else {
            Object.assign(draft,{ sport:sport.value,rules:readRules(),ruleVersion:data.ruleVersion || undefined });
            const keys = isEventSport(sport.value) ? [...entrantPicker.selectedOptions].map(option=>option.value) :
                [data.entrantA,data.entrantB];
            draft.participants = keys.filter(Boolean).map(key => {
                const [institutionId,memberId] = key.split(":"); return { institutionId,memberId };
            });
        }
        const url = "/api/matches" + (match ? "/" + match.id : "");
        let updated;
        try { updated = await api(url,match ? "PATCH" : "POST",draft); }
        catch (err) {
            if (err.status !== 409 || !/overlap/i.test(err.message) ||
                !confirm(err.message + "\nSave this fixture despite these conflicts?")) throw err;
            updated = await api(url,match ? "PATCH" : "POST",{ ...draft,acceptConflicts:true });
        }
        apply(updated); await refresh(); status(match ? "Fixture updated." : "Fixture created.");
    });
    const f = save.form;
    field(f,"title","Fixture title","text",initial.title || "");
    let sport;
    if (match) { sport = { value:match.sport }; f.append(el("p",match.sport)); }
    else sport = options(f,"Sport","sport",values(sports));
    const category = adminSettings.categories.length
        ? options(f,"Category","category",values(adminSettings.categories))
        : optional(field(f,"category","Category","text",initial.category || ""));
    if (initial.category) category.value = initial.category;
    const venue = adminSettings.venues.length ? options(f,"Venue / court","venue",values(adminSettings.venues))
        : field(f,"venue","Venue / court","text",initial.venue || "");
    if (initial.venue) venue.value = initial.venue;
    const stage=optional(field(f,"stage","Tournament stage","text",initial.stage || ""));
    if (match && match.status !== "scheduled") { category.disabled=true; stage.disabled=true; }
    const day = options(f,"Festival day","day",[0,1,2].map(i=>[String(i),"Day " + (i+1) +
        (adminSettings.days[i] ? " · " + adminSettings.days[i] : "")]));
    day.value = String(initial.day ?? 0);
    const dt = field(f,"startsAt","Scheduled date and time (IST)","datetime-local",initial.startsAt ? toIST(initial.startsAt) :
        adminSettings.days[0] ? adminSettings.days[0] + "T09:00" : "");
    day.onchange = () => { if (adminSettings.days[Number(day.value)]) dt.value =
        adminSettings.days[Number(day.value)] + "T" + (dt.value.split("T")[1] || "09:00"); };
    field(f,"duration","Venue booking duration (minutes)","number",initial.durationMinutes || 60);
    const assignment = options(f,"Assigned scorekeeper","assignedScorer",[]);
    const entrantArea = el("div"), rulesArea = el("div");
    let entrantPicker, readRules = () => ({});
    if (!match) {
        f.append(entrantArea);
        options(f,"Championship award rules","ruleVersion",[["","No points rule"],...ruleVersions.map(r=>[r._id,r.label])]);
        const detail = el("details"); detail.append(el("summary","Fixture scoring rules"),rulesArea); f.append(detail);
    }
    let sectionRevision = 0;
    async function update() {
        const request = ++sectionRevision;
        assignment.replaceChildren(new Option("Any scorekeeper assigned to this sport",""),...accounts
            .filter(a=>a.isActive && a.allowedSports.includes(sport.value)).map(a=>new Option(a.name + " (" + a.username + ")",a.id)));
        assignment.value = initial.assignedScorer || "";
        if (match) return;
        const registered = registries.filter(i=>i.active !== false).flatMap(i=>i.members
            .filter(m=>m.sport===sport.value && (!m.category || m.category.toLowerCase()===category.value.toLowerCase()))
            .map(m=>[i._id+":"+m._id,i.shortName+" · "+m.name]));
        entrantArea.replaceChildren();
        const search = optional(field(entrantArea,"entrantSearch","Find institution or entrant","search"));
        const menus = [];
        if (isEventSport(sport.value)) {
            entrantPicker = options(entrantArea,"Entrants (select at least two)","entrant",registered);
            entrantPicker.multiple = true; menus.push(entrantPicker);
        } else {
            menus.push(options(entrantArea,"Side A","entrantA",registered),options(entrantArea,"Side B","entrantB",registered));
            if (registered.length > 1) menus[1].selectedIndex = 1;
        }
        search.oninput = () => menus.forEach(menu => [...menu.options].forEach(option => {
            option.hidden = !option.textContent.toLowerCase().includes(search.value.toLowerCase()) && !option.selected;
        }));
        save.form.querySelector('button[type="submit"]')?.setAttribute("disabled","");
        try {
            const standard = await api("/api/matches/rules/" + encodeURIComponent(sport.value));
            if (request !== sectionRevision) return;
            const inherited = adminSettings.defaults.find(row=>row.sport===sport.value && row.category===category.value)
                || adminSettings.defaults.find(row=>row.sport===sport.value && !row.category);
            const defaults = { ...standard.rules, ...inherited?.rules };
            if (isEventSport(sport.value) && f.elements.stage.value.toLowerCase() !== "final") defaults.medals = 0;
            readRules = ruleFields(rulesArea,defaults,sport.value);
            save.form.querySelector('button[type="submit"]').disabled = false;
        } catch (err) { showError(err); }
    }
    if (!match) { sport.onchange = update; category.onchange = update; f.elements.stage.onchange = update; }
    save.finish(); void update();
}
function link(label, href) { const a=el("a",label); a.href=href; return a; }
function listText(value) { return value.split(/[\n;]/).map(item=>item.trim()).filter(Boolean); }
async function model() {
    [adminSettings,registries,ruleVersions,competitionList] = await Promise.all([
        api("/api/festival/admin/settings"),api("/api/institutions"),api("/api/championship/rules"),api("/api/competitions"),
    ]);
}
function settingsPanel(panel) {
    let defaults = adminSettings.defaults.slice();
    const save = labeledForm(panel,"Festival settings","Save settings",async (_f,data)=>{
        const next = { name:data.name,edition:data.edition,days:[data.day1,data.day2,data.day3],venues:listText(venues.value),
            categories:listText(categories.value),defaults,finalized:finalized.checked,tieRules:data.tieRules || null };
        if (next.finalized && !adminSettings.finalized && !confirm("Mark the championship standings final?")) return;
        await api("/api/festival/admin/settings","PUT",next); await model(); status("Festival settings saved.");
    });
    const f=save.form;
    field(f,"name","Festival name","text",adminSettings.name); field(f,"edition","Edition","text",adminSettings.edition);
    [0,1,2].forEach(i=>field(f,"day"+(i+1),"Day "+(i+1),"date",adminSettings.days[i] || ""));
    const venues=textArea(f,"Venues and courts (one per line)",adminSettings.venues.join("\n"));
    const categories=textArea(f,"Competition categories (one per line)",adminSettings.categories.join("\n"));
    const tie=options(f,"Championship tiebreak version","tieRules",[["","Share ranks when points tie"],...ruleVersions.map(row=>[row._id,row.label])]);
    tie.value=adminSettings.tieRules || "";
    const finalized=checkbox(f,"Publish standings as final",adminSettings.finalized);
    const defaultsSection=el("fieldset"); defaultsSection.append(el("legend","Reusable sport and category rules")); f.append(defaultsSection);
    const sport=options(defaultsSection,"Sport","defaultSport",values(sports));
    const category=options(defaultsSection,"Category","defaultCategory",[["","All categories"],...values(adminSettings.categories)]);
    const fields=el("div"), table=el("div"); defaultsSection.append(fields,table);
    let reader, request=0;
    function tableRows() {
        table.replaceChildren();
        for(const row of defaults) {
            const item=el("div",row.sport+" · "+(row.category || "All categories"));
            item.append(button("Edit",()=>{sport.value=row.sport;category.value=row.category;void read();}),
                button("Remove",()=>{defaults=defaults.filter(value=>value!==row);tableRows();}));
            table.append(item);
        }
    }
    async function read() {
        const seq=++request;
        const standard=await api("/api/matches/rules/"+encodeURIComponent(sport.value));
        if(seq!==request) return;
        reader=ruleFields(fields,defaults.find(row=>row.sport===sport.value&&row.category===category.value)?.rules || standard.rules,sport.value);
    }
    sport.onchange=category.onchange=()=>{void read().catch(showError);};
    defaultsSection.append(button("Save this default to settings",()=>{
        if(!reader) return;
        defaults=[...defaults.filter(row=>row.sport!==sport.value||row.category!==category.value),
            {sport:sport.value,category:category.value,rules:reader()}];
        tableRows();status("Default added. Save settings to apply it.");
    }));
    tableRows();void read().catch(showError);save.finish();
}
function rosterPanel(panel, memberMode=false) {
    const selector=el("div");panel.append(selector);
    const college=options(selector,"Institution","institution",[["","Select an institution"],...registries.map(i=>[i._id,i.name])]);
    const section=el("div");panel.append(section);
    const listing=()=>{
        section.replaceChildren();
        const inst=registries.find(i=>i._id===college.value);
        if(memberMode && !inst) return;
        if(!memberMode) {
            const create=labeledForm(section,inst?"Edit institution":"Register institution","Save institution",async (_f,data)=>{
                const item=await api("/api/institutions"+(inst?"/"+inst._id:""),inst?"PATCH":"POST",
                    {...data,logo:data.logo || inst?.logo || "",aliases:listText(aliases.value),active:active.checked});
                await model();
                college.replaceChildren(new Option("Register a new institution",""),...registries.map(i=>new Option(i.name,i._id)));
                college.value=item._id;listing();status("Institution saved.");
            });
            field(create.form,"name","Official institution name","text",inst?.name || "");
            field(create.form,"shortName","Abbreviation","text",inst?.shortName || "");
            const aliases=textArea(create.form,"Aliases (one per line)",inst?.aliases?.join("\n") || "");
            optional(field(create.form,"logo","Replace logo with HTTPS URL","url",inst?.logo?.startsWith("https://") ? inst.logo : ""));
            if(inst) {
                const upload=labeledForm(section,"Upload institution logo","Save image",async()=>{
                    const file=logo.files[0];
                    if(!file || file.size>512000 || !/\.(png|webp|jpe?g)$/i.test(file.name)) throw Error("Choose a PNG, JPEG or WebP no larger than 500 KB.");
                    const data=await fileBase64(file);
                    await api("/api/festival/admin/institutions/"+inst._id+"/logo","PUT",{data});
                    await model();listing();status("Canonical institution logo updated.");
                });
                const logo=field(upload.form,"logo","Image file","file");logo.accept="image/png,image/jpeg,image/webp";upload.finish();
            }
            const active=checkbox(create.form,"Active registration",inst?.active!==false);
            create.finish();
        } else {
            const add=labeledForm(section,"Register team or participant","Add roster entry",async (_f,data)=>{
                await api("/api/institutions/"+inst._id+"/members","POST",data);await model();listing();status("Roster entry added.");
            });
            field(add.form,"name","Registered name");
            options(add.form,"Sport","sport",values(sports));
            if(adminSettings.categories.length) options(add.form,"Category","category",[["","Open"],...values(adminSettings.categories)]);
            else optional(field(add.form,"category","Category"));
            options(add.form,"Entry type","kind",[["team","Team or pair"],["participant","Individual participant"]]);
            options(add.form,"Format","format",values(["team","individual","singles","doubles","relay"]));
            add.finish();
        }
        if(inst) festivalBoard.addTable(section,["Registered entry","Sport","Category","Format"],
            inst.members.map(m=>[m.name,m.sport,m.category,m.format || m.kind]));
    };
    college.onchange=listing;listing();
}
function fixturesPanel(panel) {
    const add=el("details"); add.append(el("summary","Schedule new fixture")); panel.append(add);
    fixtureEditor(add);
    const search=optional(field(panel,"search","Find a fixture","search"));
    const kind=options(panel,"Fixture status","status",[["","All statuses"],...values(["scheduled","live","paused","completed","postponed","cancelled"])]);
    const list=el("div");panel.append(list);
    const render=()=>{
        list.replaceChildren();
        const visible=[...fixtures.values()].filter(m=>(!kind.value || m.status===kind.value) &&
            [m.title,m.venue,m.sport,m.category].join(" ").toLowerCase().includes(search.value.toLowerCase()));
        for(const match of visible) {
            const detail=el("details");
            detail.append(el("summary", match.title+" · "+match.sport+" · "+match.status));
            detail.ontoggle=()=>{
                if(!detail.open || detail.dataset.loaded) return;
                detail.dataset.loaded="yes";
                detail.append(el("p",new Date(match.startsAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"})+" · "+match.venue));
                if(match.status!=="completed") fixtureEditor(detail,match);
                detail.append(button("Open scoring and result actions",async()=>{
                    showAdminSection("Results");
                    await select(match.id);
                    byId("match").scrollIntoView({block:"start"});
                }, false, "btn-primary"));
            };
            list.append(detail);
        }
        if(!visible.length) list.append(el("p","No fixtures match this search."));
    };
    search.oninput=kind.onchange=render;render();
}
function resultsPanel(panel) {
    const review=[...fixtures.values()].filter(m=>m.resultStatus==="submitted" || m.resultStatus==="disputed" || m.status==="completed");
    panel.append(el("p","Select a result to review the score, read its history, approve it, or record an official correction."));
    const list=el("div", undefined, "actions");
    list.style.gridTemplateColumns="1fr";
    for(const item of review) {
        const btn=button("", ()=>select(item.id), false, "fixture-btn");
        btn.dataset.status=item.status;
        const info=el("span", undefined, "fixture-btn-info");
        info.append(el("span", item.title, "fixture-btn-title"),
            el("span", [item.sport, item.venue].filter(Boolean).join(" · "), "fixture-btn-meta"));
        btn.append(info, el("span", titleCase(item.resultStatus || item.status), "fixture-status-tag"));
        list.append(btn);
    }
    if(review.length) panel.append(list);
    else panel.append(el("p","No submitted results.", "empty-hint"));
}
async function fileBase64(file) {
    const bytes=new Uint8Array(await file.arrayBuffer());
    let binary="";
    for(let i=0;i<bytes.length;i+=32768) binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
    return btoa(binary);
}
async function fileBody(file) {
    if(!file || file.size>1048576 || !/\.(csv|xlsx)$/i.test(file.name)) throw Error("Choose a CSV or XLSX file smaller than 1 MB.");
    return {filename:file.name,data:await fileBase64(file)};
}
function importsPanel(panel) {
    const menu=options(panel,"Import template","type",values(["institutions","teams","participants","fixtures","events"]));
    const template=link("Download CSV template","/api/festival/admin/template/"+menu.value);
    panel.append(template,el("p","Keep the template headers. Leave optional columns blank. Dates use an ISO timestamp with a timezone. Use a unique fixture code for each fixture."));
    const chooser=field(panel,"upload","Completed CSV or Excel workbook","file");chooser.accept=".csv,.xlsx";
    const version=options(panel,"Award rule version for imported fixtures","ruleVersion",[["","No points rule"],...ruleVersions.map(row=>[row._id,row.label])]);
    const area=el("div");
    const clear=()=>{importState=null;area.replaceChildren();};
    menu.onchange=()=>{template.href="/api/festival/admin/template/"+menu.value;clear();};chooser.onchange=clear;version.onchange=clear;
    async function review(upload) {
        try {
            const body={...upload,ruleVersion:version.value || undefined};
            const rows=await api("/api/festival/admin/import/"+menu.value+"/preview","POST",body);
            importState={type:menu.value,body,rows};
            area.replaceChildren(el("h3","Import preview"),el("p",rows.filter(r=>!r.error&&!r.skip).length+" ready · "+
                rows.filter(r=>r.error).length+" invalid · "+rows.filter(r=>r.skip).length+" skipped"));
            festivalBoard.addTable(area,["Row","Record","Validation"],rows.map(r=>[r.line,r.label,r.error ||
                r.warnings.join("; ") || "Ready"]));
            if(rows.some(r=>r.error)) {
                area.append(el("p","Edit the flagged rows below, or upload a corrected workbook."));
                const changed = rows.map(row => ({...row.source}));
                rows.forEach((row, index) => {
                    if(!row.error) return;
                    const box=el("details");box.append(el("summary","Correct row "+row.line+" · "+row.label));
                    for(const [key,value] of Object.entries(row.source)) {
                        const input=optional(field(box,key,titleCase(key),"text",value));
                        input.oninput=()=>{changed[index][key]=input.value;};
                    }
                    area.append(box);
                });
                area.append(button("Validate edited rows",()=>{
                    const headers=Object.keys(changed[0]);
                    const cell=value=>'"'+String(value ?? "").replaceAll('"','""')+'"';
                    const lines=[headers,...changed.map(row=>headers.map(key=>row[key]))];
                    const bytes=new TextEncoder().encode(lines.map(row=>row.map(cell).join(",")).join("\r\n"));
                    let binary="";
                    for(let i=0;i<bytes.length;i+=32768) binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
                    void review({filename:"corrected-import.csv",data:btoa(binary)});
                }));
                return;
            }
            const consent=checkbox(area,"Accept the listed overlap warnings",false);
            const commit=button("Confirm import",async()=>{
                if(!importState || !confirm("Save the validated rows? Existing fixture codes will be skipped.")) return;
                commit.disabled=true;
                try {
                    const result=await api("/api/festival/admin/import/"+importState.type+"/commit","POST",
                        {...importState.body,acceptWarnings:consent.checked});
                    clear();area.append(el("p","Created "+result.created+" records. "+result.failed+" failed."));
                    festivalBoard.addTable(area,["Row","Record","Outcome"],result.rows.map(r=>[r.line,r.label,r.error || r.status]));
                    await refresh();await model();status("Import has an audit record.");
                } catch(err){showError(err);commit.disabled=false;}
            });
            area.append(commit);
        }catch(err){showError(err);}
    }
    panel.append(button("Validate and preview",async()=> {
        try { await review(await fileBody(chooser.files[0])); } catch(err) { showError(err); }
    }),area);
    const exports=el("div");exports.className="portal-links";
    for(const type of ["institutions","teams","participants","schedule","results","standings","sport-points"])
        exports.append(link("Export "+type.replace("-"," ")+" (CSV)","/api/festival/admin/export/"+type));
    panel.append(el("h3","Exports"),exports);
}
function bulkPanel(panel) {
    const form=el("form");form.onsubmit=e=>e.preventDefault();panel.append(form);
    const eligible=[...fixtures.values()].filter(m=>["scheduled","paused","postponed"].includes(m.status));
    const selection=options(form,"Fixtures to update (select multiple)","fixtures",eligible.map(m=>[m.id,m.title+" · "+m.sport]));
    selection.multiple=true;selection.size=8;
    const minutes=optional(field(form,"shift","Move scheduled time by minutes (negative moves earlier)","number"));
    const venue=adminSettings.venues.length?options(form,"New venue","venue",[["","Keep existing"],...values(adminSettings.venues)]):
        optional(field(form,"venue","New venue"));
    const scorer=options(form,"Scorekeeper","assignedScorer",[["","Keep existing"],["none","Remove assignment"],
        ...accounts.filter(a=>a.isActive).map(a=>[a.id,a.name])]);
    const area=el("div");
    form.append(button("Preview bulk changes",async()=>{
        try {
            const body={fixtures:[...selection.selectedOptions].map(option=>({id:option.value,revision:fixtures.get(option.value).revision})),
                shiftMinutes:minutes.value===""?undefined:Number(minutes.value),venue:venue.value || undefined,
                assignedScorer:scorer.value==="none"?null:scorer.value || undefined};
            const rows=await api("/api/festival/admin/bulk/preview","POST",body);
            area.replaceChildren();
            festivalBoard.addTable(area,["Fixture","Proposed start","Conflicts"],rows.map(r=>[r.title,new Date(r.startsAt).toLocaleString("en-IN",
                {timeZone:"Asia/Kolkata"}),r.warnings.join("; ")]));
            const consent=checkbox(area,"Accept the listed overlaps");
            const save=button("Confirm changes",async()=>{
                if(!confirm("Apply these changes to the selected fixtures?")) return;
                save.disabled=true;
                try {
                    const report=await api("/api/festival/admin/bulk/commit","POST",{ ...body,acceptWarnings:consent.checked });
                    area.replaceChildren();festivalBoard.addTable(area,["Fixture","Outcome"],report.rows.map(r=>[r.title,r.status]));
                    await refresh();status("Bulk change results were recorded.");
                } catch(err){showError(err);save.disabled=false;}
            });area.append(save);
        }catch(err){showError(err);}
    }),area);
}
function championshipPanel(panel) {
    const entry=el("form");entry.onsubmit=e=>e.preventDefault();panel.append(entry);
    field(entry,"label","New immutable rule version label");
    const tiebreak=options(entry,"Tiebreak order","tiebreak",[["","Shared rank"],["gold,silver,bronze","Gold, then silver, then bronze"],
        ["medals,gold","Medal count, then gold"],["gold","Gold medals"]]);
    const cards=el("div"), output=el("div");entry.append(cards);
    const readers=[];
    function add() {
        const f=el("fieldset"); f.append(el("legend","Points allocation"));
        const type=options(f,"Source","type",[["placement","Final competition placement"],["event","Event result"],["fixture","Individual match result"]]);
        const sport=options(f,"Sport","sport",[["","All sports"],...values(sports)]);
        const category=adminSettings.categories.length?options(f,"Category","category",[["","All categories"],...values(adminSettings.categories)]):
            optional(field(f,"category","Category (blank for all)"));
        const rankFields=el("div"); f.append(rankFields);
        const ranks=[];
        const rank=()=>{const input=field(rankFields,"rank","Place "+(ranks.length+1)+" points","number","0");
            input.min="0";ranks.push(input);};
        rank();rank();rank();f.append(button("Add placement tier",rank));
        const medalFields=["gold","silver","bronze"].map(name=>field(f,name,titleCase(name)+" medal points","number","0"));
        const draw=field(f,"draw","Draw points per side (matches only)","number","0");
        type.onchange=()=>draw.parentElement.hidden=type.value!=="fixture";type.onchange();
        const weight=field(f,"weight","Weight multiplier","number","1");weight.step="0.01";weight.min="0";
        const reader=()=>({type:type.value,sport:sport.value || undefined,category:category.value || undefined,
            ranks:ranks.map(value=>Number(value.value)),medals:Object.fromEntries(medalFields.map(control=>[control.name,Number(control.value)])),
            drawPoints:type.value==="fixture"?Number(draw.value):undefined,weight:Number(weight.value)});
        readers.push(reader);cards.append(f);
        f.append(button("Remove allocation",()=>{readers.splice(readers.indexOf(reader),1);f.remove();}));
    }
    add();entry.append(button("Add sport or category allocation",add));
    entry.append(button("Preview rule effects",async()=>{
        if(!entry.reportValidity()) return;
        const body={label:entry.elements.label.value,allocations:readers.map(fn=>fn()),tiebreak:listText(tiebreak.value.replaceAll(",",";"))};
        try {
            const rows=await api("/api/festival/admin/championship-preview","POST",body);
            output.replaceChildren(el("p","Illustrative calculation against existing approved results. Saving creates a new version; prior awards retain their existing rules."));
            if(rows.length) festivalBoard.addTable(output,["Approved result","Institution","Medal","Points"],
                rows.map(r=>[r.title,r.institution,r.medal,r.points]));
            else output.append(el("p","No approved results match these allocations."));
            output.append(button("Confirm and save rule version",async()=>{
                if(!confirm("Save this immutable rules version?")) return;
                try{await api("/api/championship/rules","POST",body);await model();status("Rules version saved.");championshipPanelReset();}
                catch(err){showError(err);}
            }));
        }catch(err){showError(err);}
    }),output);
    const championshipPanelReset=()=>{panel.replaceChildren();championshipPanel(panel);};
    const versions=[["","No points rule"],...ruleVersions.map(row=>[row._id,row.label])];
    const create=labeledForm(panel,"Register competition","Create competition",async (_f,data)=>{
        await api("/api/competitions","POST",{...data,ruleVersion:data.ruleVersion || undefined});await model();championshipPanelReset();
    });
    field(create.form,"title","Competition title");options(create.form,"Sport","sport",values(sports));
    field(create.form,"category","Category");options(create.form,"Points version","ruleVersion",versions);create.finish();
    for(const competition of competitionList) {
        const detail=el("details");detail.append(el("summary",competition.title+" · "+competition.category));panel.append(detail);
        const placements=[];
        const save=labeledForm(detail,"Official placements","Approve placements",async (_f,data)=>{
            if(!confirm("Publish these placements and replace the prior award totals?")) return;
            await api("/api/competitions/"+competition.id+"/placements","PUT",{expectedRevision:competition.revision,
                commandId:newId(),reason:data.reason,placements:placements.map(fn=>fn())});
            await model();championshipPanelReset();status("Official placements saved.");
        });
        const addPlace=previous=>{
            const block=el("fieldset");
            const i=options(block,"Institution","institution",registries.map(row=>[row._id,row.name]));
            i.value=previous?.institutionId || registries[placements.length]?._id || "";
            const rank=field(block,"rank","Placement","number",previous?.rank || placements.length+1);rank.min="1";
            const read=()=>({institutionId:i.value,rank:Number(rank.value)});placements.push(read);
            block.append(button("Remove placement",()=>{placements.splice(placements.indexOf(read),1);block.remove();}));
            save.form.insertBefore(block,save.form.querySelector('button[type="submit"]'));
        };
        competition.placements.forEach(addPlace);save.form.append(button("Add placement",()=>addPlace()));
        field(save.form,"reason","Official reason");save.finish();
    }
}
async function overviewPanel(panel) {
    const all=[...fixtures.values()];
    const measurements=[["Live",all.filter(m=>m.status==="live").length],["Upcoming",all.filter(m=>m.status==="scheduled").length],
        ["Completed",all.filter(m=>m.status==="completed").length],["Pending approval",all.filter(m=>m.resultStatus==="submitted").length],
        ["Unassigned",all.filter(m=>["scheduled","live"].includes(m.status)&&!m.assignedScorer).length]];
    const cards=el("div");cards.className="portal-metrics";
    measurements.forEach(([label,count])=>{const card=el("div");card.append(el("strong",String(count)),el("span",label));cards.append(card);});
    panel.append(cards);
    const [audit,standings,publicSettings]=await Promise.all([api("/api/festival/admin/audit"),api("/api/championship"),api("/api/festival")]);
    if(!panel.isConnected || panel.dataset.tab!=="Overview") return;
    const issues=all.filter(m=>["live","scheduled"].includes(m.status)&&!m.assignedScorer);
    if(issues.length) panel.append(el("p",issues.length+" active or upcoming fixtures have no designated scorekeeper."));
    const activity=all.slice().sort((a,b)=>Date.parse(b.updatedAt)-Date.parse(a.updatedAt)).slice(0,6);
    panel.append(el("h3","Recently updated fixtures"));
    festivalBoard.addTable(panel,["Fixture","Status","Updated"],activity.map(m=>[m.title,m.status,new Date(m.updatedAt).toLocaleString("en-IN")]));
    panel.append(el("h3","Championship leaders"));
    festivalBoard.addTable(panel,["Institution","Points"],standings.slice(0,5).map(r=>[r.name,r.points]));
    panel.append(el("h3","Recent administrative activity"));
    festivalBoard.addTable(panel,["When","Action","Record","Outcome"],audit.slice(0,15).map(r=>
        [new Date(r.createdAt).toLocaleString("en-IN"),titleCase(r.action),r.target,r.status]));
    for (const record of audit.filter(item=>item.details?.rows?.length).slice(0,6)) {
        const details=el("details");details.append(el("summary",titleCase(record.action)+" · "+
            (record.details.filename || record.target || "Fixture updates")));
        festivalBoard.addTable(details,["Row or fixture","Outcome","Feedback"],record.details.rows.map(row=>[
            row.label || fixtures.get(row.id)?.title || row.line || "Fixture",row.status,row.error || (row.warnings || []).join("; "),
        ]));
        panel.append(details);
    }
    if(publicSettings.synthetic) {
        let simulation=await api("/api/festival/admin/simulator");
        panel.append(el("h3","Synthetic festival simulator"));
        const message=el("p",(simulation.running?"Running":"Paused")+" · "+simulation.speed+"×");
        panel.append(message);
        const simActions=el("div", undefined, "actions");
        for(const action of ["start","pause","resume","accelerate","reset"])simActions.append(button(titleCase(action),async()=>{
            if(action==="reset"&&!confirm("Reset only the isolated synthetic festival? Demo sessions will be signed out."))return;
            try{simulation=await api("/api/festival/admin/simulator","POST",{action});
                message.textContent=action==="reset"?"Reset started. Sign in again once fixtures are available.":
                    (simulation.running?"Running":"Paused")+" · "+simulation.speed+"×";
            }catch(err){showError(err);}
        }, false, action==="reset" ? "btn-danger" : action==="start"||action==="resume" ? "btn-primary" : "btn-muted"));
        panel.append(simActions);
    }
}
const adminPanels={
    Overview:overviewPanel, Settings:settingsPanel, Institutions:panel=>rosterPanel(panel), Roster:panel=>rosterPanel(panel,true),
    Fixtures:fixturesPanel, Imports:importsPanel, "Bulk changes":bulkPanel,
    Scorekeepers:panel=>dashboard(panel), Results:resultsPanel, Championship:championshipPanel,
};
async function showAdminSection(tab) {
    const panel=byId("admin-panel");panel.dataset.tab=tab;panel.replaceChildren(el("h2",tab));
    const isResults=tab==="Results";
    byId("match").hidden=!isResults;
    for(const item of byId("admin-navigation").querySelectorAll("button")) item.setAttribute("aria-pressed",String(item.textContent===tab));
    try{await adminPanels[tab](panel);}catch(err){showError(err);}
}
async function startAdmin() {
    await model();
    accounts=await api("/api/auth/users");
    const nav=byId("admin-navigation");
    nav.replaceChildren(...Object.keys(adminPanels).map(label=>button(label,()=>{void showAdminSection(label);})));
    byId("head").hidden=false;void showAdminSection("Overview");
}
