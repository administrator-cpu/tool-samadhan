import http from 'k6/http';
import { check } from 'k6';
import exec from 'k6/execution';
import { Counter, Rate, Trend } from 'k6/metrics';

const BASE_URL = (__ENV.BASE_URL || 'http://localhost:4000').replace(/\/+$/, '');
const EMAIL = __ENV.EMAIL || '';
const PASSWORD = __ENV.PASSWORD || '';
const ENDPOINT = (__ENV.ENDPOINT || 'tickets').trim();
const STEP_DURATION = Number(__ENV.STEP_DURATION || 10);
const STEP_GAP = Number(__ENV.STEP_GAP || 2);
const SLO_P95_MS = Number(__ENV.SLO_P95_MS || 500);
const ABORT_ON_BREAK = (__ENV.ABORT_ON_BREAK || 'true').toLowerCase() !== 'false';
const SUMMARY_OUT = __ENV.SUMMARY_OUT || '';

const DEFAULT_STEPS = ENDPOINT === 'login'
  ? [5, 10, 20, 40, 80, 150]
  : [10, 25, 50, 100, 200, 400, 700, 1000];

const STEPS = __ENV.STEPS
  ? __ENV.STEPS.split(',').map((s) => Number(s.trim())).filter((n) => Number.isFinite(n) && n > 0)
  : DEFAULT_STEPS;

const ENDPOINTS = {
  health:                { method: 'GET',  path: () => '/health',                               auth: false, desc: 'Health check (no DB)' },
  categories:            { method: 'GET',  path: () => '/api/categories',                       auth: false, desc: 'Active issue categories' },
  unassigned_categories: { method: 'GET',  path: () => '/api/categories/unassigned',            auth: false, desc: 'Unassigned issue categories' },
  me:                    { method: 'GET',  path: () => '/api/users/me',                         auth: true,  desc: 'Current authenticated user' },
  tickets:               { method: 'GET',  path: () => '/api/tickets?page=1&limit=10',          auth: true,  desc: 'Paginated tickets list' },
  ticket_detail:         { method: 'GET',  path: (d) => `/api/tickets/${d.ticketId}`,           auth: true,  desc: 'Single ticket timeline', requiresTicket: true },
  stats:                 { method: 'GET',  path: () => '/api/tickets/stats',                    auth: true,  desc: 'Admin dashboard stats' },
  dristhi:               { method: 'GET',  path: () => '/api/tickets/admin-dristhi',            auth: true,  desc: 'Admin Dristhi monthly metrics' },
  resolved:              { method: 'GET',  path: () => '/api/tickets/resolved?page=1&limit=10', auth: true,  desc: 'Resolved tickets list' },
  earliest_year:         { method: 'GET',  path: () => '/api/tickets/earliest-year',            auth: true,  desc: 'Earliest ticket year' },
  employees:             { method: 'GET',  path: () => '/api/users/employees?page=1&limit=10',  auth: true,  desc: 'Paginated employees list' },
  agents:                { method: 'GET',  path: () => '/api/users/agents',                     auth: true,  desc: 'All support agents' },
  customers:             { method: 'GET',  path: () => '/api/users/customers?page=1&limit=10',  auth: true,  desc: 'Paginated customers list' },
  login:                 { method: 'POST', path: () => '/api/login',                            auth: false, desc: 'Admin login (argon2 + session insert)' },
};

const MIXED_WEIGHTS = [
  { key: 'tickets',       weight: 30 },
  { key: 'ticket_detail', weight: 15 },
  { key: 'stats',         weight: 15 },
  { key: 'categories',    weight: 10 },
  { key: 'me',            weight: 10 },
  { key: 'customers',     weight: 10 },
  { key: 'employees',     weight: 5 },
  { key: 'dristhi',       weight: 5 },
];

if (ENDPOINT !== 'mixed' && !ENDPOINTS[ENDPOINT]) {
  throw new Error(`Unknown ENDPOINT="${ENDPOINT}". Valid values: mixed, ${Object.keys(ENDPOINTS).join(', ')}`);
}

// Per-step custom metrics so handleSummary produces an exact per-RPS table.
const stepMetrics = {};
const scenarios = {};
const thresholds = {};

STEPS.forEach((rps, idx) => {
  const name = `rps_${rps}`;
  const startSec = idx * (STEP_DURATION + STEP_GAP);

  stepMetrics[name] = {
    rps,
    dur: new Trend(`step_${rps}_dur`, true),
    err: new Rate(`step_${rps}_err`),
    reqs: new Counter(`step_${rps}_reqs`),
    s2xx: new Counter(`step_${rps}_s2xx`),
    s4xx: new Counter(`step_${rps}_s4xx`),
    s5xx: new Counter(`step_${rps}_s5xx`),
    s0: new Counter(`step_${rps}_s0`),
  };

  scenarios[name] = {
    executor: 'constant-arrival-rate',
    rate: rps,
    timeUnit: '1s',
    duration: `${STEP_DURATION}s`,
    startTime: `${startSec}s`,
    gracefulStop: '3s',
    preAllocatedVUs: Math.min(250, Math.max(20, Math.ceil(rps * 0.6))),
    maxVUs: Math.min(1200, Math.max(100, rps * 2)),
    tags: { step: String(rps), endpoint: ENDPOINT },
  };

  if (ABORT_ON_BREAK) {
    const evalAfter = `${startSec + Math.max(4, STEP_DURATION - 1)}s`;
    thresholds[`http_req_failed{step:${rps}}`] = [
      { threshold: 'rate<0.20', abortOnFail: true, delayAbortEval: evalAfter },
    ];
    thresholds[`http_req_duration{step:${rps}}`] = [
      { threshold: 'p(95)<5000', abortOnFail: true, delayAbortEval: evalAfter },
    ];
  }
});

export const options = {
  discardResponseBodies: true,
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
  scenarios,
  thresholds,
};

function pickMixedKey() {
  let roll = Math.random() * 100;
  for (const item of MIXED_WEIGHTS) {
    roll -= item.weight;
    if (roll <= 0) return item.key;
  }
  return 'tickets';
}

export function setup() {
  const needsAuth = ENDPOINT === 'mixed' || ENDPOINTS[ENDPOINT].auth;
  const needsTicket = ENDPOINT === 'mixed' || ENDPOINTS[ENDPOINT].requiresTicket;
  const needsCreds = needsAuth || ENDPOINT === 'login';

  if (needsCreds && (!EMAIL || !PASSWORD)) {
    throw new Error('EMAIL and PASSWORD env vars are required (pass -e EMAIL=... -e PASSWORD=...)');
  }

  const state = { token: '', refreshToken: '', ticketId: '' };

  if (needsAuth) {
    const loginRes = http.post(
      `${BASE_URL}/api/login`,
      JSON.stringify({ email: EMAIL, password: PASSWORD }),
      {
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'k6-loadtest-setup' },
        responseType: 'text',
        timeout: '15s',
      }
    );

    if (loginRes.status !== 200) {
      throw new Error(`Setup login failed: HTTP ${loginRes.status} — ${loginRes.body}`);
    }

    const parsed = JSON.parse(loginRes.body);
    state.token = parsed?.data?.accessToken || '';
    state.refreshToken = parsed?.data?.refreshToken || '';
    if (!state.token) {
      throw new Error(`Setup login succeeded but accessToken missing in response: ${loginRes.body}`);
    }
  }

  if (needsTicket) {
    const listRes = http.get(`${BASE_URL}/api/tickets?page=1&limit=1`, {
      headers: { Authorization: `Bearer ${state.token}` },
      responseType: 'text',
      timeout: '15s',
    });

    if (listRes.status === 200) {
      const parsed = JSON.parse(listRes.body);
      const list = parsed?.data?.tickets || parsed?.data || [];
      if (Array.isArray(list) && list.length > 0 && list[0]?.id) {
        state.ticketId = String(list[0].id);
      }
    }
    if (!state.ticketId && ENDPOINT === 'ticket_detail') {
      throw new Error('No tickets found in database to benchmark GET /api/tickets/:id');
    }
  }

  return state;
}

export default function (data) {
  const scenarioName = exec.scenario.name;
  const m = stepMetrics[scenarioName];
  const stepTag = String(m.rps);

  let targetKey = ENDPOINT === 'mixed' ? pickMixedKey() : ENDPOINT;
  if (targetKey === 'ticket_detail' && !data.ticketId) {
    targetKey = 'tickets';
  }

  const spec = ENDPOINTS[targetKey];
  const url = `${BASE_URL}${spec.path(data)}`;
  const headers = { 'User-Agent': 'k6-loadtest' };
  if (spec.auth) {
    headers.Authorization = `Bearer ${data.token}`;
  }

  const params = {
    headers,
    timeout: '10s',
    tags: { step: stepTag, endpoint: targetKey },
  };

  let res;
  if (spec.method === 'POST') {
    headers['Content-Type'] = 'application/json';
    res = http.post(url, JSON.stringify({ email: EMAIL, password: PASSWORD }), params);
  } else {
    res = http.get(url, params);
  }

  const ok = res.status >= 200 && res.status < 300;
  check(res, { 'status 2xx': () => ok });

  m.reqs.add(1);
  m.dur.add(res.timings.duration);
  m.err.add(!ok);
  if (res.status === 0) m.s0.add(1);
  else if (res.status < 300) m.s2xx.add(1);
  else if (res.status < 500) m.s4xx.add(1);
  else m.s5xx.add(1);
}

export function teardown(data) {
  if (data?.refreshToken) {
    http.post(
      `${BASE_URL}/api/logout`,
      JSON.stringify({ refreshToken: data.refreshToken }),
      {
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'k6-loadtest-teardown' },
        timeout: '10s',
      }
    );
  }
}

export function handleSummary(data) {
  const rows = [];
  let sweetSpotRps = 0;
  let firstDegradedRps = null;
  let firstBrokenRps = null;

  for (const rps of STEPS) {
    const reqMetric = data.metrics[`step_${rps}_reqs`];
    const durMetric = data.metrics[`step_${rps}_dur`];
    const errMetric = data.metrics[`step_${rps}_err`];
    const count = reqMetric?.values?.count || 0;
    if (count === 0) continue;

    const achievedRps = count / STEP_DURATION;
    const avg = durMetric?.values?.avg ?? 0;
    const p50 = durMetric?.values?.med ?? 0;
    const p95 = durMetric?.values?.['p(95)'] ?? 0;
    const p99 = durMetric?.values?.['p(99)'] ?? 0;
    const max = durMetric?.values?.max ?? 0;
    const errPct = (errMetric?.values?.rate ?? 0) * 100;
    const s2xx = data.metrics[`step_${rps}_s2xx`]?.values?.count || 0;
    const s4xx = data.metrics[`step_${rps}_s4xx`]?.values?.count || 0;
    const s5xx = data.metrics[`step_${rps}_s5xx`]?.values?.count || 0;
    const s0 = data.metrics[`step_${rps}_s0`]?.values?.count || 0;
    const completionRatio = achievedRps / rps;

    let status = 'OK';
    if (errPct >= 1 || p95 >= 2000 || completionRatio < 0.80) {
      status = 'BROKEN';
      if (firstBrokenRps === null) firstBrokenRps = rps;
    } else if (p95 >= SLO_P95_MS || completionRatio < 0.95) {
      status = 'DEGRADED';
      if (firstDegradedRps === null) firstDegradedRps = rps;
    } else if (firstBrokenRps === null && firstDegradedRps === null) {
      sweetSpotRps = rps;
    }

    rows.push({
      targetRps: rps,
      achievedRps: Number(achievedRps.toFixed(1)),
      count,
      avgMs: Number(avg.toFixed(1)),
      p50Ms: Number(p50.toFixed(1)),
      p95Ms: Number(p95.toFixed(1)),
      p99Ms: Number(p99.toFixed(1)),
      maxMs: Number(max.toFixed(1)),
      errPct: Number(errPct.toFixed(2)),
      s2xx,
      s4xx,
      s5xx,
      s0,
      status,
    });
  }

  const droppedIterations = data.metrics?.dropped_iterations?.values?.count || 0;
  const specDesc = ENDPOINT === 'mixed' ? 'Mixed weighted admin read workload' : ENDPOINTS[ENDPOINT].desc;

  const lines = [
    '',
    `=== k6 Load Test Report: ${ENDPOINT} (${specDesc}) ===`,
    `Base URL: ${BASE_URL} | Step Duration: ${STEP_DURATION}s | SLO p95 < ${SLO_P95_MS}ms | Dropped Iterations: ${droppedIterations}`,
    'Target | Achieved | Reqs  | Avg(ms) | p50(ms) | p95(ms) | p99(ms) | Err(%) | 2xx/4xx/5xx/TO | Status',
    '-------+----------+-------+---------+---------+---------+---------+--------+----------------+---------',
    ...rows.map((r) =>
      `${String(r.targetRps).padStart(6)} | ${String(r.achievedRps).padStart(8)} | ${String(r.count).padStart(5)} | ${String(r.avgMs).padStart(7)} | ${String(r.p50Ms).padStart(7)} | ${String(r.p95Ms).padStart(7)} | ${String(r.p99Ms).padStart(7)} | ${String(r.errPct).padStart(6)} | ${`${r.s2xx}/${r.s4xx}/${r.s5xx}/${r.s0}`.padStart(14)} | ${r.status}`
    ),
    '',
    `Sweet Spot (Max Healthy RPS): ${sweetSpotRps} RPS | Degraded at: ${firstDegradedRps ?? 'None'} RPS | Broken at: ${firstBrokenRps ?? 'None (> ' + STEPS[STEPS.length - 1] + ')'} RPS`,
    '',
  ];

  const out = { stdout: lines.join('\n') };
  if (SUMMARY_OUT) {
    out[SUMMARY_OUT] = JSON.stringify({
      endpoint: ENDPOINT,
      description: specDesc,
      baseUrl: BASE_URL,
      stepDurationSec: STEP_DURATION,
      sloP95Ms: SLO_P95_MS,
      droppedIterations,
      sweetSpotRps,
      firstDegradedRps,
      firstBrokenRps,
      steps: rows,
    }, null, 2);
  }
  return out;
}
