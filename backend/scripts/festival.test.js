const test = require("node:test");
const assert = require("node:assert/strict");
const { csv, csvCells, parseFile } = require("../src/services/spreadsheets");
const { resolveInstitution, assertUniqueInstitution, institutionInput, conflicts, localDate, isoDay } = require("../src/services/festival");
const Excel = require("exceljs");

test("CSV parses quoted names and multiline values; exports neutralize formulas", async () => {
    assert.deepEqual(csvCells('name,notes\r\n"College, East","a\nb"').slice(1), [["College, East","a\nb"]]);
    assert.match(csv([["=1+2","@note","-6"]]), /"'=1\+2","'@note","'-6"/);
    const upload=await parseFile("sample.csv",Buffer.from("Name,Country\nAster,India").toString("base64"));
    assert.deepEqual(upload.rows[0].values,{name:"Aster",country:"India"});
    await assert.rejects(parseFile("invalid.xls",Buffer.from("bad").toString("base64")));
    await assert.rejects(parseFile("invalid.xlsx",Buffer.from("bad").toString("base64")));
});

test("Excel import accepts dates and rejects formula cells", async () => {
    const workbook=new Excel.Workbook(), sheet=workbook.addWorksheet("Fixtures");
    sheet.addRow(["Name","Date"]);
    sheet.addRow(["Aster",new Date("2030-03-02T08:00:00Z")]);
    let data=Buffer.from(await workbook.xlsx.writeBuffer()).toString("base64");
    const parsed=await parseFile("test.xlsx",data);
    assert.equal(parsed.rows[0].values.date,"2030-03-02T08:00:00.000Z");
    sheet.getCell("A2").value={formula:"1+2",result:3};
    data=Buffer.from(await workbook.xlsx.writeBuffer()).toString("base64");
    await assert.rejects(parseFile("test.xlsx",data), /formulas/);
});

test("canonical aliases resolve once; duplicate and ambiguous institutions fail", () => {
    const values=[{_id:"one",name:"Aster University",shortName:"AU",aliases:["Aster College"]}];
    assert.equal(resolveInstitution(values,"  aster college ")._id,"one");
    assert.throws(()=>assertUniqueInstitution(institutionInput({name:"Other",shortName:"Other",aliases:["AU"]}),values),/already owns/);
    assert.throws(()=>resolveInstitution([...values,{_id:"two",name:"Second",shortName:"AU"}],"AU"),/Ambiguous/);
});

test("venue, entrant and scorekeeper collisions use intervals and ignore cancelled fixtures", () => {
    const a={matchId:"a",title:"A",startsAt:"2030-02-10T10:00:00Z",durationMinutes:60,venue:"Court 1",
        assignedScorer:"user",participants:[{memberId:"p1"}]};
    const b={...a,matchId:"b",title:"B",startsAt:"2030-02-10T10:30:00Z"};
    assert.equal(conflicts(a,b).length,3);
    assert.deepEqual(conflicts(a,{...b,status:"cancelled"}),[]);
    assert.deepEqual(conflicts(a,{...b,startsAt:"2030-02-10T11:00:00Z"}),[]);
    assert.equal(localDate("2030-02-10T20:00:00Z"),"2030-02-11");
    assert.equal(isoDay("2030-02-30"),false);
});
