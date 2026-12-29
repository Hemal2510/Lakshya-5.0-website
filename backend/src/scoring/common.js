const error = (message, status = 400) => Object.assign(new Error(message), { status });
const assert = (condition, message, status) => { if (!condition) throw error(message, status); };
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const sides = ["A", "B"];
const side = value => { assert(sides.includes(value), "Choose side A or B"); return value; };
const other = value => value === "A" ? "B" : "A";
const pair = () => ({ A: 0, B: 0 });
const leader = ({ A, B }) => A === B ? null : A > B ? "A" : "B";
const won = winner => ({ kind: "winner", winner });
const draw = () => ({ kind: "draw" });
const race = (p, target, margin, cap = Infinity) => {
    const a = leader(p);
    return a && p[a] >= target && (p[a] >= cap || p[a] - p[other(a)] >= margin) ? a : null;
};
const number = (min, max) => value => integer(value, min, max);
const oneOf = (...values) => value => values.includes(value);
const boolean = value => typeof value === "boolean";
const text = (max = 80) => value => typeof value === "string" && value.trim() && value.length <= max;

function config(defaults, checks, input = {}) {
    assert(input && typeof input === "object" && !Array.isArray(input), "Rules must be an object");
    for (const [key, value] of Object.entries(input)) {
        assert(Object.hasOwn(checks, key) && checks[key](value), "Invalid rule: " + key);
    }
    return { ...defaults, ...input };
}
module.exports = { error, assert, integer, sides, side, other, pair, leader, won, draw, race, number, oneOf, boolean, text, config };
