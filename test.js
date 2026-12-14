const assert = require('assert');
const E = require('../public/engine.js');
const now = new Date('2026-12-10T10:00:00+04:00');
// demo workforce: same as front end
const em = [['AE1',1,18500,true],['AE2',2,12000,true],['AE3',2,9800,true],['AE4',3,8500,true],['AE5',2,14000,true],['AE6',3,9000,true],['AE7',1,21000,true],['AE8',3,7200,true],['AE9',3,8000,true],['AE10',2,15500,true],['AE11',3,7500,true],['AE12',2,13000,true],['AE13',3,5200,true],['AE14',3,5500,true],['AE15',3,8200,false],['AE16',5,6500,true]];
let list = em.map(([id,level,salary,pension])=>({id,emirati:true,jobTitle:'x',level,salary,pension,payrollActive:id!=='AE11'}));
for (let i=0;i<224;i++) list.push({id:'EX'+i,emirati:false,jobTitle:'y',level:i<145?2:4,salary:9000,pension:false,payrollActive:true});
const c = E.computeCompliance(list, now);
assert.equal(c.skilledRoles,160); assert.equal(c.counted,12); assert.equal(c.required,16); assert.equal(c.gap,4);
assert.equal(c.fineExposureMonthly,40000); assert.equal(c.integrityFlags.length,1); assert.equal(c.period,'H2 2026');
const p = E.buildPlan(list, now);
assert.deepEqual(p.steps.map(s=>s.employeeId||'hire'),['AE15','AE14','AE13','hire']);
assert.equal(p.steps[3].hires,2); assert.equal(p.planAnnualCost, 0+6000+9600+144000); assert.equal(p.fixesAnnualCost,15600); assert.equal(p.newHiresAnnualSalary,144000); assert.equal(p.fixesClosed,3);
const s = E.simulate(list,{resign:['AE1']},now); assert.equal(s.after.gap,5);
const s2 = E.simulate(list,{register_pension:['AE15'],salary_changes:[{id:'AE13',new_salary:6000},{id:'AE14',new_salary:6000}],hire_emiratis:2},now); assert.equal(s2.after.gap,0);
// period roll-over
assert.equal(E.activePeriod(new Date('2027-01-05')).id,'2027-H1');
// import
const n = E.normalizeEmployees([{ 'Employee ID':'1','Name':'A','Nationality':'UAE','Job Title':'Acc','Skill Level':'2','Salary':'7,000','Social Security':'Yes'},{'Name':'B','Nationality':'India','Skill Level':'x','Salary':'5000'}]);
assert.equal(n.employees[0].emirati,true); assert.equal(n.employees[0].salary,7000); assert.equal(n.employees[0].pension,true); assert.equal(n.errors.length,1);
console.log('engine OK');

// agent loop with mocked models: Gemini fails (rate limit), falls over to Groq (OpenAI format)
const agent = require('../api/agent.js');
const oa = (calls, text) => ({ choices:[{ message:{ content:text||'', tool_calls: calls && calls.map((c,i)=>({id:'c'+i, type:'function', function:{name:c[0], arguments:JSON.stringify(c[1])}})) }}], usage:{prompt_tokens:1500, completion_tokens:100} });
const script = [
  oa([['get_compliance_status',{}]]),
  oa([['build_lowest_cost_plan',{}]]),
  oa([['propose_action',{type:'register_pension',employee_id:'AE15',reason:'not registered'}],['propose_action',{type:'salary_adjustment',employee_id:'AE14',new_salary:5000,reason:'bad'}],['propose_action',{type:'salary_adjustment',employee_id:'GHOST',new_salary:6000,reason:'bad id'}]]),
  oa(null,'Gap is 4. Actions are waiting for approval.')
];
let call=0; const sent=[];
global.fetch = async (url,opts)=>{
  sent.push({url, body:JSON.parse(opts.body)});
  if (url.indexOf('generativelanguage')!==-1) return {ok:false,status:429,text:async()=>'quota'};
  return {ok:true,json:async()=>script[call++]};
};
process.env.GEMINI_API_KEY='g'; process.env.GROQ_API_KEY='q';
const providers = agent.getProviders();
assert.deepEqual(providers.map(p=>p.id),['gemini','groq']);
agent.runAgent({mode:'event',message:'AE1 resigned',employees:list,lang:'en'},providers).then(out=>{
  assert.equal(out.provider,'groq'); assert.equal(out.failover[0].status,429);
  assert.equal(out.trace.length,5); assert.equal(out.proposals.length,1);
  assert.ok(out.trace[3].output.error && out.trace[4].output.error);
  assert.equal(out.reply,'Gap is 4. Actions are waiting for approval.');
  assert.equal(out.estimatedCostUSD,0);
  const groq = sent.filter(s=>s.url.indexOf('groq')!==-1);
  assert.equal(groq[0].body.tools.length,5);
  assert.equal(groq[1].body.messages[3].role,'tool');
  assert.ok(JSON.stringify(sent).indexOf('Ahmed')===-1);
  console.log('agent loop + failover OK');
}).catch(e=>{console.error(e);process.exit(1)});
