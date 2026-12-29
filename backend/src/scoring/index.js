const games = require("./games");
const tennis = require("./tennis");
const periods = require("./periods");
const cricket = require("./cricket");
const events = require("./events");
const { assert } = require("./common");

const modules = {
    Aquatics: events, Athletics: events, Basketball: periods, Cricket: cricket, Football: periods,
    Volleyball: games, Hockey: periods, Badminton: games, Tennis: tennis, "Table Tennis": games,
    Squash: games, "Water Polo": periods,
};
function engine(sport) {
    assert(Object.hasOwn(modules, sport), "Unknown sport");
    return modules[sport];
}
function rules(sport, input) {
    const module = engine(sport);
    return [tennis, cricket].includes(module) ? module.rules(input) : module.rules(sport, input);
}
function initial(sport, options) {
    const module = engine(sport);
    const sportState = module.start(options);
    const [scoreA, scoreB] = module.display(sportState);
    return { sportState, scoreA, scoreB, clock: module.clock?.(sportState, options) ||
        { mode: "off", elapsedMs: 0, startedAt: null, durationMs: 0 } };
}
function view(match) {
    const module = engine(match.sport);
    return { ...module.view(match.sportState, match.rules, match), detectedResult: module.result(match.sportState, match.rules, match) };
}
module.exports = { engine, rules, initial, view, SPORTS: Object.keys(modules), isEvent: sport => engine(sport) === events };
