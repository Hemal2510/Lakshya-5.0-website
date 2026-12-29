const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const Module = require("node:module");
const ts = require("typescript");
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const { MemoryRouter } = require("react-router-dom");
const scoring = require("../../backend/src/scoring");
const compiled = new Map();
function load(name) {
    const file = path.resolve(__dirname, "../src/pages/Live/", name);
    if (compiled.has(file)) return compiled.get(file);
    const instance = new Module(file);
    instance.filename = file;
    instance.paths = Module._nodeModulePaths(path.dirname(file));
    const library = instance.require.bind(instance);
    instance.require = name => name === "./contract" ? load("contract.ts") : library(name);
    instance._compile(ts.transpileModule(fs.readFileSync(file, "utf8"), { compilerOptions: {
        jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    }}).outputText, file);
    compiled.set(file, instance.exports);
    return instance.exports;
}
test("lower revisions and older equal-revision snapshots cannot overwrite current scores", () => {
    const {mergeFixture}=load("contract.ts");
    const snapshot={id:"one",revision:3,serverTime:"2030-01-01T01:00:00Z",scoreA:"5"};
    const state=mergeFixture({},snapshot);
    assert.equal(mergeFixture(state,{...snapshot,revision:2,scoreA:"1"}),state);
    assert.equal(mergeFixture(state,{...snapshot,serverTime:"2029-01-01T00:00:00Z"}),state);
    assert.equal(mergeFixture(state,{...snapshot,revision:4,scoreA:"6"}).one.scoreA,"6");
});
test("all 12 scoreboards render the authoritative sport-specific payload", () => {
    const {Scoreboard,matchPath}=load("Scoreboard.tsx");
    const expected={Aquatics:"Participant",Athletics:"Participant",Cricket:"Innings and chase",
        Basketball:"Scoring by",Football:"Scoring by",Hockey:"Scoring by","Water Polo":"Scoring by",
        Volleyball:"Points and sets",Tennis:"Points and sets",Badminton:"Points and games","Table Tennis":"Points and games",Squash:"Points and games"};
    for(const sport of scoring.SPORTS) {
        const rules=scoring.rules(sport);
        const match={id:"one",sport,rules,title:sport+" validation",status:"live",resultStatus:"live",
            teamA:"Aster",teamB:"Cedar",startsAt:"2030-01-01T00:00:00Z",participants:[{name:"Aster"},{name:"Cedar"}],
            ...scoring.initial(sport,rules)};
        match.sportState=scoring.view(match);
        const html=renderToStaticMarkup(React.createElement(MemoryRouter,{},React.createElement(Scoreboard,{match,institutions:[]})));
        assert(html.toLowerCase().includes(expected[sport].toLowerCase()),sport);
        assert.equal(matchPath(match),"/live/"+(scoring.isEvent(sport)?"event":"match")+"/one");
    }
});

test("navigation scroll prioritizes history restoration, anchors and page changes", () => {
    const { scrollIntent } = load("../../components/ui/NavigationScroll.tsx");
    const previous = { pathname: "/live/schedule", hash: "" };
    const saved = { left: 0, top: 640 };
    assert.deepEqual(scrollIntent(previous, { ...previous }, "PUSH"), {});
    assert.deepEqual(scrollIntent(previous, { pathname: "/live", hash: "" }, "PUSH"), { position: { left: 0, top: 0 } });
    assert.deepEqual(scrollIntent(previous, { ...previous, hash: "#day-2" }, "PUSH"), { hash: "#day-2" });
    assert.deepEqual(scrollIntent(null, { pathname: "/", hash: "#venue" }, "POP"), { hash: "#venue" });
    assert.deepEqual(scrollIntent(previous, { pathname: "/", hash: "#venue" }, "POP", saved), { position: saved });
});
