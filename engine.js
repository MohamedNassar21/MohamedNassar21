/* ==========================================================================
   Tawteen Agent — Rules engine (shared by the browser and the server)
   All compliance numbers come from this file. The AI never calculates them.
   ========================================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) { module.exports = factory(); }
  else { root.TawteenEngine = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {

  /* ---------- 1. Rules (versioned) ----------
     Periods are checked in order; the first deadline still in the future is active.
     "assumed: true" marks targets not yet confirmed by MoHRE. */
  var RULES = {
    version: '2026-12',
    minSalary: 6000,            // AED / month; below this an Emirati does not count
    requirePension: true,       // social security registration + contributions required
    skilledLevels: [1, 2, 3],   // MoHRE skill levels counted as "skilled"
    finePerMonth: 10000,        // AED per missing Emirati per month
    periods: [
      { id: '2026-H2', label: 'H2 2026', deadline: '2026-12-31T23:59:59+04:00', targetRate: 0.10, assumed: false },
      { id: '2027-H1', label: 'H1 2027', deadline: '2027-06-30T23:59:59+04:00', targetRate: 0.11, assumed: true },
      { id: '2027-H2', label: 'H2 2027', deadline: '2027-12-31T23:59:59+04:00', targetRate: 0.12, assumed: true }
    ]
  };

  function activePeriod(now) {
    var t = (now || new Date()).getTime();
    for (var i = 0; i < RULES.periods.length; i++) {
      if (new Date(RULES.periods[i].deadline).getTime() > t) return RULES.periods[i];
    }
    return RULES.periods[RULES.periods.length - 1];
  }

  /* ---------- 2. Data import ----------
     Accepts rows from CSV/Excel with flexible column names. */
  var COLS = {
    id: ['id', 'employee id', 'emp id', 'employee_id', 'staff id'],
    name: ['name', 'full name', 'employee name', 'employee'],
    nationality: ['nationality', 'nation', 'country'],
    jobTitle: ['job title', 'title', 'role', 'position', 'job'],
    skillLevel: ['skill level', 'level', 'skill', 'mohre level', 'skill_level'],
    salary: ['salary', 'monthly salary', 'basic salary', 'gross salary', 'salary (aed)'],
    pension: ['pension', 'social security', 'gpssa', 'pension registered', 'social security registered'],
    payrollActive: ['payroll active', 'active on payroll', 'attendance', 'payroll', 'active']
  };

  function pick(row, keys) {
    for (var k in row) {
      if (!row.hasOwnProperty(k)) continue;
      var nk = String(k).trim().toLowerCase();
      if (keys.indexOf(nk) !== -1) return row[k];
    }
    return undefined;
  }
  function toBool(v, dflt) {
    if (v === undefined || v === null || v === '') return dflt;
    var s = String(v).trim().toLowerCase();
    return ['yes', 'y', 'true', '1', 'registered', 'active', 'نعم'].indexOf(s) !== -1;
  }
  function isEmirati(nat) {
    var s = String(nat || '').trim().toLowerCase();
    return ['uae', 'ae', 'emirati', 'united arab emirates', 'إماراتي', 'اماراتي', 'الإمارات'].indexOf(s) !== -1;
  }

  function normalizeEmployees(rows) {
    var out = [], errors = [];
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var nat = pick(r, COLS.nationality);
      var level = parseInt(pick(r, COLS.skillLevel), 10);
      var salary = parseFloat(String(pick(r, COLS.salary) || '').replace(/[^0-9.]/g, ''));
      var name = pick(r, COLS.name);
      if (!name && !nat) continue; // empty row
      if (isNaN(level) || level < 1 || level > 9) errors.push({ row: i + 2, field: 'skill level' });
      if (isNaN(salary)) errors.push({ row: i + 2, field: 'salary' });
      out.push({
        id: String(pick(r, COLS.id) || ('R' + (i + 1))),
        name: String(name || ('Employee ' + (i + 1))),
        emirati: isEmirati(nat),
        jobTitle: String(pick(r, COLS.jobTitle) || ''),
        level: isNaN(level) ? 9 : level,
        salary: isNaN(salary) ? 0 : salary,
        pension: toBool(pick(r, COLS.pension), false),
        payrollActive: toBool(pick(r, COLS.payrollActive), true)
      });
    }
    return { employees: out, errors: errors };
  }

  /* ---------- 3. Compliance check ---------- */
  function checkEmployee(e) {
    if (!e.emirati) return { counts: false, reasons: ['notEmirati'] };
    var reasons = [];
    if (RULES.skilledLevels.indexOf(e.level) === -1) reasons.push('nonSkilled');
    if (e.salary < RULES.minSalary) reasons.push('belowSalary');
    if (RULES.requirePension && !e.pension) reasons.push('noPension');
    return { counts: reasons.length === 0, reasons: reasons };
  }

  function computeCompliance(list, now) {
    var period = activePeriod(now);
    var skilled = 0, emiratis = 0, counted = 0;
    var notCounted = [], integrityFlags = [];
    for (var i = 0; i < list.length; i++) {
      var e = list[i];
      if (RULES.skilledLevels.indexOf(e.level) !== -1) skilled++;
      if (!e.emirati) continue;
      emiratis++;
      var c = checkEmployee(e);
      if (c.counts) counted++;
      else notCounted.push({ id: e.id, jobTitle: e.jobTitle, level: e.level, salary: e.salary, pension: e.pension, reasons: c.reasons });
      if (e.payrollActive === false) integrityFlags.push({ id: e.id, jobTitle: e.jobTitle, issue: 'noPayrollOrAttendance' });
    }
    var required = Math.ceil(skilled * period.targetRate);
    var gap = Math.max(0, required - counted);
    var ms = new Date(period.deadline).getTime() - (now || new Date()).getTime();
    return {
      rulesVersion: RULES.version,
      period: period.label, periodAssumed: period.assumed, deadline: period.deadline.slice(0, 10),
      daysToDeadline: Math.max(0, Math.ceil(ms / 86400000)),
      targetRate: period.targetRate,
      totalEmployees: list.length, skilledRoles: skilled, emiratis: emiratis,
      counted: counted, required: required, gap: gap,
      ratio: skilled ? Math.round((counted / skilled) * 10000) / 100 : 0, // percent, 2 dp
      fineExposureMonthly: gap * RULES.finePerMonth,
      fineExposureYearly: gap * RULES.finePerMonth * 12,
      compliant: gap === 0,
      notCounted: notCounted,
      integrityFlags: integrityFlags
    };
  }

  /* ---------- 4. Planner: lowest-cost path to close the gap ----------
     Fix existing skilled Emiratis first (cheapest), then hire. */
  function fixCost(e) {
    var cost = 0;
    if (e.salary < RULES.minSalary) cost += (RULES.minSalary - e.salary) * 12;
    return cost; // social security: contributions only, no salary change
  }
  function buildPlan(list, now) {
    var c = computeCompliance(list, now);
    var remaining = c.gap, steps = [];
    var fixable = c.notCounted.filter(function (n) { return n.reasons.indexOf('nonSkilled') === -1; });
    fixable.sort(function (a, b) { return fixCost(a) - fixCost(b); });
    for (var i = 0; i < fixable.length && remaining > 0; i++) {
      var f = fixable[i];
      var actions = [];
      if (f.reasons.indexOf('noPension') !== -1) actions.push('register_pension');
      if (f.reasons.indexOf('belowSalary') !== -1) actions.push('salary_adjustment');
      steps.push({ employeeId: f.id, actions: actions, newSalary: Math.max(f.salary, RULES.minSalary), annualCost: fixCost(f), closes: 1 });
      remaining--;
    }
    if (remaining > 0) {
      // Each new hire also adds a skilled role, which can raise the required number.
      var rate = activePeriod(now).targetRate;
      var countedAfterFixes = c.counted + (c.gap - remaining);
      var hires = 0;
      while (countedAfterFixes + hires < Math.ceil((c.skilledRoles + hires) * rate) && hires < 5000) hires++;
      steps.push({ actions: ['post_job_nafis'], hires: hires, annualCost: hires * RULES.minSalary * 12, closes: remaining, note: 'minimum salary cost; real salary depends on the role. New hires also add skilled roles, so the number of hires can be higher than the remaining gap.' });
    }
    var total = steps.reduce(function (s, x) { return s + x.annualCost; }, 0);
    var fixesCost = 0, hiresSalary = 0, hires = 0;
    steps.forEach(function (x) { if (x.hires) { hiresSalary += x.annualCost; hires += x.hires; } else fixesCost += x.annualCost; });
    return {
      gap: c.gap, steps: steps,
      fixesClosed: steps.filter(function (x) { return x.employeeId; }).length,
      fixesAnnualCost: fixesCost,                 // extra cost of fixing current staff (salary top-ups)
      newHires: hires,
      newHiresAnnualSalary: hiresSalary,          // salaries for real, productive new roles (not a penalty)
      planAnnualCost: total,
      finesAvoidedYearly: c.fineExposureYearly,
      note: 'All figures from the rules engine. New-hire salaries pay for real work, so compare fines mainly with fixesAnnualCost.'
    };
  }

  /* ---------- 5. Scenario simulation ("what if") ---------- */
  function clone(list) { return list.map(function (e) { var o = {}; for (var k in e) o[k] = e[k]; return o; }); }
  function applyChanges(list, ch) {
    var out = clone(list); ch = ch || {};
    var byId = {}; out.forEach(function (e) { byId[e.id] = e; });
    (ch.resign || []).forEach(function (id) { out = out.filter(function (e) { return e.id !== id; }); });
    (ch.register_pension || []).forEach(function (id) { if (byId[id]) byId[id].pension = true; });
    (ch.salary_changes || []).forEach(function (s) { if (byId[s.id]) byId[s.id].salary = Number(s.new_salary) || byId[s.id].salary; });
    (ch.promote || []).forEach(function (p) { if (byId[p.id]) byId[p.id].level = Number(p.new_level) || byId[p.id].level; });
    var n = Math.min(Number(ch.hire_emiratis) || 0, 500);
    for (var i = 0; i < n; i++) out.push({ id: 'NEW' + (i + 1), name: 'New hire', emirati: true, jobTitle: 'Skilled role', level: 3, salary: RULES.minSalary, pension: true, payrollActive: true });
    var x = Math.min(Number(ch.hire_expats_skilled) || 0, 5000);
    for (var j = 0; j < x; j++) out.push({ id: 'NEWX' + (j + 1), name: 'New hire', emirati: false, jobTitle: 'Skilled role', level: 2, salary: 10000, pension: false, payrollActive: true });
    return out;
  }
  function strip(c) { var o = {}; for (var k in c) if (k !== 'notCounted' && k !== 'integrityFlags') o[k] = c[k]; return o; }
  function simulate(list, changes, now) {
    return { before: strip(computeCompliance(list, now)), after: strip(computeCompliance(applyChanges(list, changes), now)), changes: changes };
  }

  /* ---------- 6. Privacy: mask data before it leaves the browser ---------- */
  function maskForAI(list) {
    return list.map(function (e) {
      return { id: e.id, emirati: e.emirati, jobTitle: String(e.jobTitle || '').slice(0, 60), level: e.level, salary: e.salary, pension: e.pension, payrollActive: e.payrollActive };
    });
  }

  return {
    RULES: RULES, activePeriod: activePeriod, normalizeEmployees: normalizeEmployees,
    checkEmployee: checkEmployee, computeCompliance: computeCompliance,
    buildPlan: buildPlan, applyChanges: applyChanges, simulate: simulate, maskForAI: maskForAI
  };
}));
