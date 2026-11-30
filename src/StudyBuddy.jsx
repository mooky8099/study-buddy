import { useState, useEffect, useRef, useMemo } from "react";
// ▼ Firebase 실시간 DB
import { initializeApp } from "firebase/app";
import { getFirestore, doc, onSnapshot, runTransaction } from "firebase/firestore";

// ─────────────────────────────────────────────
// 우리집 공부방 — v9-FB "Pastel Clean · 실시간 + 위치"
// · 모든 기기가 Firestore로 같은 데이터를 실시간 공유
// · 학생별 자기 탭만 / 공부로그 / 승인취소 기록 / 위치 공유
// · 완료 체크: 1차=학생 / 2차=부모 명시
// ─────────────────────────────────────────────

// ⚠️ 여기에 본인 Firebase 프로젝트 설정을 붙여넣으세요 (가이드 3장 참고)
//    firebase.google.com → 프로젝트 설정 → "내 앱" → SDK 설정 및 구성 → "구성"
const firebaseConfig = {
  apiKey: "AIzaSyCM1NYuoGP8L1biO5N9-MUQk5f2NjTZ6Sw",
  authDomain: "study-room0826.firebaseapp.com",
  projectId: "study-room0826",
  storageBucket: "study-room0826.firebasestorage.app",
  messagingSenderId: "64330897178",
  appId: "1:64330897178:web:73e6c42f238de660e63ea3"
};

const fbApp = initializeApp(firebaseConfig);
const db = getFirestore(fbApp);
// 온 가족이 같은 문서를 봄: collection "studyroom" 안의 문서 "shared"
const DOC_REF = doc(db, "studyroom", "shared");

// Firebase 연결 키가 아직 예시값("여기에-...")인지 검사 → 연결 안내를 위해 사용
const FB_CONFIGURED = !String(firebaseConfig.apiKey || "").includes("여기에");

const APP_VERSION = "v11.3-FB";
// 배포(빌드)한 날짜. 코드를 수정해 다시 배포할 때마다 이 값을 그날 날짜로 갱신하면 홈 하단에 자동 반영됩니다.
const LAST_UPDATED = "2026-11-30";
const MASTERS = [
  { name: "이경묵", pw: "6476" },
  { name: "민지선", pw: "5551" },
  { name: "민지혜", pw: "5421" },
];
const ALLOWED_KIDS = ["이서준", "이주아", "권휘"];
// 학생 이름 → 프로필 키 매핑 (학생 로그인 시 자기 탭만 보이게)
const KID_KEY_BY_NAME = { "이서준": "first", "이주아": "second", "권휘": "third" };
const RESET_PW = "0000";
const DAY_LABELS = ["월", "화", "수", "목", "금", "토", "일"];

const SUBJECTS = [
  { id: "math", label: "수학", dot: "text-sky-500" },
  { id: "eng", label: "영어", dot: "text-rose-500" },
  { id: "kor", label: "국어", dot: "text-amber-500" },
  { id: "sci", label: "과학", dot: "text-emerald-500" },
  { id: "soc", label: "사회", dot: "text-violet-500" },
  { id: "rev", label: "복습", dot: "text-stone-500" },
];

// 혼공 누적 목표 시간 (시간 단위)
const STUDY_GOAL_HOURS = 5840;
// 타이머 자동 종료 시간(분). 이 시간이 지나면 자동으로 종료되고 기록된다.
// 끄는 걸 잊어도 이 값을 넘겨 기록되지 않는다.
const SESSION_LIMIT_MIN = 50;
// 자동 종료 후 권장 휴식 시간(분)
const BREAK_MIN = 5;
// 주간 목표 시간(시간). 5,840시간은 너무 멀어서 체감이 안 되므로 짧은 목표를 함께 보여줌
const WEEKLY_GOAL_HOURS = 10;

// 진동 알림 (지원하는 기기에서만 동작, 소리는 사용하지 않음)
// 기기별 설정으로 끌 수 있음 (서버에 저장하지 않음)
const VIBRATE_KEY = "studybuddy-vibrate";
const vibrateOn = () => {
  try { return localStorage.getItem(VIBRATE_KEY) !== "0"; } catch (e) { return true; }
};
const buzz = (pattern) => {
  try {
    if (navigator.vibrate && vibrateOn()) navigator.vibrate(pattern);
  } catch (e) { /* 미지원 기기 무시 */ }
};
const BUZZ_SESSION_END = [200, 100, 200, 100, 400]; // 50분 완료
const BUZZ_BREAK_END = [150, 80, 150];              // 휴식 끝
const BUZZ_TAP = 30;                                // 가벼운 확인

// 특별 포인트: 부모(관리자)가 체크하면 그날 20포인트 지급
const BONUS_PTS = 20;
const BONUS_ITEMS = [
  { id: "focus8", label: "혼공시간 8시간 달성", icon: "⏱" },
  { id: "self", label: "뭐든 스스로 해냅니다", icon: "💪" },
  { id: "praise", label: "칭찬해주십셔!!", icon: "🎉" },
];

// 파스텔 테마: 서준=블루, 주아=레드, 휘=그린
const THEMES = {
  first: {
    name: "첫째", realName: "이서준", grade: "중1",
    bg: "bg-sky-400", bgHover: "bg-sky-300", bgSoft: "bg-sky-50",
    text: "text-sky-500", textDeep: "text-sky-600", border: "border-sky-300", ring: "#38bdf8",
    grad: "from-sky-300 to-sky-400", glow: "rgba(56, 189, 248, 0.25)",
  },
  second: {
    name: "둘째", realName: "이주아", grade: "초5",
    bg: "bg-rose-400", bgHover: "bg-rose-300", bgSoft: "bg-rose-50",
    text: "text-rose-500", textDeep: "text-rose-600", border: "border-rose-300", ring: "#fb7185",
    grad: "from-rose-300 to-rose-400", glow: "rgba(251, 113, 133, 0.25)",
  },
  third: {
    name: "셋째", realName: "권휘", grade: "중1",
    bg: "bg-emerald-400", bgHover: "bg-emerald-300", bgSoft: "bg-emerald-50",
    text: "text-emerald-500", textDeep: "text-emerald-600", border: "border-emerald-300", ring: "#34d399",
    grad: "from-emerald-300 to-emerald-400", glow: "rgba(52, 211, 153, 0.25)",
  },
};

// 작업(op)은 화면·저장 트랜잭션에서 여러 번 다시 적용되므로 매번 같은 결과가 나와야 한다.
// 작업을 적용하는 동안에는 시계와 난수를 "그 작업이 만들어진 시각/고유 시드"로 고정한다.
let opClock = null;
let opRand = null;
const now = () => (opClock ?? Date.now());
const rnd = () => (opRand ? opRand() : Math.random());
// 문자열 시드 → 결정적 난수 생성기 (FNV-1a 해시 + mulberry32)
const seededRand = (seed) => {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const runOp = (op, data) => {
  opClock = op.at;
  opRand = seededRand(op.id);
  try { return op.fn(data) ?? data; }
  finally { opClock = null; opRand = null; }
};
// 로그인 세션은 기기마다 다르므로 Firestore에는 저장하지 않음
const stripSession = (d) => { const { session, ...rest } = d; return rest; };

// 버전 비교: "v10.8-FB" → [10, 8]
const verNum = (v) => {
  const m = String(v || "").match(/v?(\d+)\.(\d+)/);
  return m ? [Number(m[1]), Number(m[2])] : [0, 0];
};
// a가 b보다 높은 버전인가
const verGt = (a, b) => {
  const A = verNum(a), B = verNum(b);
  return A[0] !== B[0] ? A[0] > B[0] : A[1] > B[1];
};
// 캐시까지 비우고 완전히 새로 받기 (홈 화면 추가 앱은 캐시가 오래 남음)
const hardReload = async () => {
  try {
    if (window.caches) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch (e) { /* 무시 */ }
  try {
    if (navigator.serviceWorker) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
  } catch (e) { /* 무시 */ }
  window.location.reload();
};

// 데이터가 "사실상 비어 있는 초기 상태"인지 판별 (덮어쓰기 사고 방지용 공용 함수)
const looksEmptyData = (d) => {
  if (!d) return true;
  const noLogs = (d.history || []).length === 0 && (d.activityLog || []).length === 0;
  const noKidData = ["first", "second", "third"].every((k) => {
    const p = d[k] || {};
    return (p.points || 0) === 0
      && (p.purchases || []).length === 0
      && (p.bonuses || []).length === 0
      && (p.timerLogs || []).length === 0;
  });
  return noLogs && noKidData;
};

// 이 기기에 마지막 정상(서버 확인) 데이터를 안전 사본으로 보관 → 사고 시 복구용
const SAFETY_KEY = "studybuddy-safety";
const saveLocalSafety = (parsed) => {
  try {
    if (looksEmptyData(parsed)) return; // 빈 데이터는 사본으로 남기지 않음
    localStorage.setItem(SAFETY_KEY, JSON.stringify({ at: Date.now(), data: parsed }));
  } catch (e) { /* 저장공간 부족 등은 무시 */ }
};
const readLocalSafety = () => {
  try {
    const raw = localStorage.getItem(SAFETY_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
};
const isSameDay = (a, b) => {
  const da = new Date(a), db = new Date(b);
  return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate();
};
const fmtDate = (ms) => new Date(ms).toLocaleDateString("ko-KR", { year: "numeric", month: "long", day: "numeric", weekday: "short" });
const fmtTime = (ms) => new Date(ms).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
const fmtDateTime = (ms) => `${new Date(ms).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" })} ${fmtTime(ms)}`;
const pad2 = (n) => String(n).padStart(2, "0");
const toMin = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const addMin = (time, dur) => {
  const total = toMin(time) + (dur || 0);
  return `${pad2(Math.floor(total / 60) % 24)}:${pad2(total % 60)}`;
};
const fmtRange = (t) => (t.time ? `${t.time}~${addMin(t.time, t.duration || 0)}` : "없음");
const fmtDur = (m) => {
  if (m <= 0) return "0분";
  if (m < 60) return `${m}분`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h}시간 ${rem}분` : `${h}시간`;
};
const todayStartMs = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };

const seedProfile = (todos, rewards) => ({
  points: 0, todos, rewards, purchases: [], usedRewards: {},
  timerActive: null, timerLogs: [], bonuses: [],
});

const middleSchoolSeed = (prefix) => seedProfile(
  [
    { id: `${prefix}1`, text: "수학 문제집 2쪽 풀기", subject: "math", pts: 10, time: "16:00", duration: 50, studentDone: false, done: false, createdAt: now(), doneAt: null },
    { id: `${prefix}2`, text: "영어 단어 20개 암기", subject: "eng", pts: 10, time: "17:00", duration: 30, studentDone: false, done: false, createdAt: now(), doneAt: null },
  ],
  [
    { id: `${prefix}r1`, name: "게임 30분 이용권", cost: 50 },
    { id: `${prefix}r2`, name: "용돈 1,000원", cost: 100 },
    { id: `${prefix}r3`, name: "주말 늦잠 쿠폰", cost: 80 },
  ]
);

const DEFAULT_DATA = {
  first: middleSchoolSeed("f"),
  second: seedProfile(
    [
      { id: "s1", text: "받아쓰기 연습하기", subject: "kor", pts: 10, time: "15:00", duration: 30, studentDone: false, done: false, createdAt: now(), doneAt: null },
      { id: "s2", text: "영어 동화책 읽기", subject: "eng", pts: 10, time: "16:30", duration: 20, studentDone: false, done: false, createdAt: now(), doneAt: null },
    ],
    [
      { id: "sr1", name: "아이스크림 쿠폰", cost: 30 },
      { id: "sr2", name: "만화책 1권", cost: 60 },
      { id: "sr3", name: "놀이터 1시간", cost: 40 },
    ]
  ),
  third: middleSchoolSeed("h"),
  history: [],
  activityLog: [],
  chat: [],
  locations: {},
  users: MASTERS.map((m) => ({ ...m, role: "master", createdAt: now() })),
  loginLogs: [],
};

// 저장된 프로필에 누락된 키만 기본값으로 채우고, 저장된 값(포인트·할일·보상·구매·사용·타이머 등)은 절대 덮어쓰지 않음
const normProfile = (saved, fallback) => {
  const base = saved || fallback || {};
  return {
    points: base.points ?? 0,
    todos: base.todos ?? [],
    rewards: base.rewards ?? [],
    purchases: base.purchases ?? [],
    usedRewards: base.usedRewards ?? {},
    timerActive: base.timerActive ?? null,
    timerLogs: base.timerLogs ?? [],
    bonuses: base.bonuses ?? [],
    // 미래 버전에서 추가될 수 있는 알 수 없는 필드도 그대로 보존
    ...base,
  };
};
const mergeMasters = (users) => {
  const merged = [...(users || [])];
  MASTERS.forEach((m) => {
    if (!merged.some((u) => u.name === m.name)) merged.push({ ...m, role: "master", createdAt: now() });
  });
  return merged.length ? merged : DEFAULT_DATA.users;
};
// 서버 문서 → 앱 데이터 (기본값을 먼저 깔고 저장된 값으로 덮어써서 "저장된 내역은 유지 + 새 필드만 보강")
const normalizeDoc = (parsed) => ({
  ...DEFAULT_DATA,
  ...stripSession(parsed || {}),
  first: normProfile(parsed?.first, DEFAULT_DATA.first),
  second: normProfile(parsed?.second, DEFAULT_DATA.second),
  third: normProfile(parsed?.third, DEFAULT_DATA.third),
  history: parsed?.history || [],
  activityLog: parsed?.activityLog || [],
  chat: parsed?.chat || [],
  locations: parsed?.locations || {},
  loginLogs: parsed?.loginLogs || [],
  users: mergeMasters(parsed?.users),
});

// 대기 중인 작업(op)들을 순서대로 적용. 작업 하나가 실패해도 나머지는 계속 적용한다.
const applyOps = (base, ops) =>
  ops.reduce((acc, op) => {
    try { return runOp(op, acc); } catch (e) { console.error("작업 적용 실패:", e); return acc; }
  }, base);

// 로그인 상태는 기기별로 localStorage에 보관 (새로고침해도 유지)
const SESSION_KEY = "studybuddy-session";
const readSession = () => { try { return localStorage.getItem(SESSION_KEY) || null; } catch (e) { return null; } };
const writeSession = (name) => {
  try { if (name) localStorage.setItem(SESSION_KEY, name); else localStorage.removeItem(SESSION_KEY); } catch (e) { /* 무시 */ }
};

// 시간 있는 할 일 먼저(시간순), 시간 없는 건 최근 등록순
const byTime = (a, b) => {
  if (a.time && b.time) return a.time.localeCompare(b.time);
  if (a.time) return -1;
  if (b.time) return 1;
  return (b.createdAt || 0) - (a.createdAt || 0);
};

// 로컬 기준 YYYY-MM-DD (toISOString은 UTC라 한국 시간 오전 9시 전엔 어제 날짜가 됨)
const localDateStr = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

function startOfWeek() {
  const d = new Date();
  const day = (d.getDay() + 6) % 7;
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - day);
  return d.getTime();
}
function startOfMonth() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime();
}

// 연속 학습일(스트릭): 오늘(또는 어제)부터 거슬러 올라가며 공부 기록이 있는 날을 센다
function computeStreak(profile) {
  const logs = profile.timerLogs || [];
  if (logs.length === 0) return 0;
  const days = new Set(logs.map((l) => new Date(l.at).toDateString()));
  let streak = 0;
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  // 오늘 아직 안 했으면 어제부터 세기 시작 (오늘 중에 하면 이어지므로 끊긴 걸로 보지 않음)
  if (!days.has(d.toDateString())) d.setDate(d.getDate() - 1);
  while (days.has(d.toDateString())) {
    streak += 1;
    d.setDate(d.getDate() - 1);
  }
  return streak;
}

// 이번 주 공부한 시간(분)
function weeklyStudyMin(profile) {
  const ws = startOfWeek();
  return (profile.timerLogs || []).filter((l) => l.at >= ws).reduce((s, l) => s + l.minutes, 0);
}

function computeStats(profile, start, end) {
  const inRange = (ms) => ms != null && ms >= start && ms < end;
  const todos = profile.todos.filter((t) => inRange(t.createdAt) || inRange(t.doneAt));
  const doneList = todos.filter((t) => t.done && inRange(t.doneAt));
  const rate = todos.length ? Math.round((doneList.length / todos.length) * 100) : 0;
  const pts = doneList.reduce((s, t) => s + t.pts, 0);
  const bySubject = SUBJECTS.map((s) => {
    const list = todos.filter((t) => t.subject === s.id);
    const d = list.filter((t) => t.done && inRange(t.doneAt)).length;
    return { ...s, total: list.length, done: d, pct: list.length ? Math.round((d / list.length) * 100) : 0 };
  }).filter((s) => s.total > 0);
  return { total: todos.length, done: doneList.length, rate, pts, bySubject };
}

function computeTimerStats(profile, start, end) {
  const logs = (profile.timerLogs || []).filter((l) => l.at >= start && l.at < end);
  const total = logs.reduce((sum, l) => sum + l.minutes, 0);
  const bySubject = SUBJECTS.map((s) => ({
    ...s,
    minutes: logs.filter((l) => l.subject === s.id).reduce((sum, l) => sum + l.minutes, 0),
  })).filter((s) => s.minutes > 0);
  return { total, bySubject, count: logs.length };
}

const card = "bg-white rounded-3xl border border-stone-100 shadow-[0_2px_12px_-4px_rgba(0,0,0,0.06)]";
const input = "bg-stone-50 border border-stone-200 text-stone-900 placeholder-stone-400 focus:outline-none focus:border-stone-400 focus:bg-white rounded-2xl transition-colors";
const label = "text-[11px] font-bold tracking-wide text-stone-400";

const SectionLabel = ({ children, accent, right }) => (
  <div className="flex items-center justify-between">
    <div className="flex items-center gap-2">
      <span className={`w-1 h-3.5 rounded-full ${accent || "bg-stone-300"}`}></span>
      <span className="text-xs font-extrabold text-stone-500">{children}</span>
    </div>
    {right}
  </div>
);

// 나눔스퀘어 네오 계열 웹폰트 로드
function FontLoader() {
  useEffect(() => {
    const id = "nanum-square-neo-font";
    if (document.getElementById(id)) return;
    // @font-face 주입
    const style = document.createElement("style");
    style.id = id;
    style.textContent = `
      @font-face {
        font-family: 'NanumSquareNeo';
        src: url('https://cdn.jsdelivr.net/gh/projectnoonnu/noonfonts_2108@1.1/NanumSquareNeo-Variable.woff2') format('woff2-variations');
        font-weight: 300 900;
        font-display: swap;
      }
    `;
    document.head.appendChild(style);
  }, []);
  return null;
}

const FONT = { fontFamily: "'NanumSquareNeo', 'Pretendard', -apple-system, sans-serif" };

export default function StudyBuddy() {
  const [data, setData] = useState(DEFAULT_DATA);
  // 로그인 세션은 기기마다 다르므로 서버 데이터와 분리해 이 기기에만 보관
  const [session, setSessionState] = useState(readSession);
  const setSession = (name) => { writeSession(name); setSessionState(name); };
  const [kid, setKid] = useState("first");
  const [tab, setTab] = useState("home");
  const [loaded, setLoaded] = useState(false);
  const [connected, setConnected] = useState(false);
  const [ruleError, setRuleError] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [saveBlocked, setSaveBlocked] = useState(false);
  const [resyncKey, setResyncKey] = useState(0);
  const [syncing, setSyncing] = useState(true);
  const [saveErrCode, setSaveErrCode] = useState("");
  const [staleDevice, setStaleDevice] = useState(null);
  const [updateAvailable, setUpdateAvailable] = useState(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  // 휴식 종료 시각(ms). 자동 종료 후 5분 휴식 안내용. 기기별 상태라 서버에 저장하지 않음
  const [breakUntil, setBreakUntil] = useState(null);
  // 방금 끝난 세션 (이어서 하기 버튼용)
  const [lastSession, setLastSession] = useState(null);
  const [toast, setToast] = useState(null);
  const [kbOpen, setKbOpen] = useState(false);
  const [targetDate, setTargetDate] = useState(() => todayStartMs());
  const [shareLoc, setShareLoc] = useState(() => {
    try { return localStorage.getItem("studybuddy-shareloc") === "1"; } catch { return false; }
  });
  const toastTimer = useRef(null);

  const currentUser = data.users.find((u) => u.name === session) || null;
  const isMaster = currentUser?.role === "master";
  // 학생이면 자기 프로필로 고정, 부모(관리자)면 선택한 탭 사용
  const myKidKey = currentUser ? KID_KEY_BY_NAME[currentUser.name] : null;
  const activeKid = isMaster ? kid : (myKidKey || kid);
  const theme = THEMES[activeKid];
  const profile = data[activeKid];

  // 학생 로그인 시 자기 탭으로 자동 이동 + 관리자 탭 접근 차단
  useEffect(() => {
    if (!isMaster && myKidKey) setKid(myKidKey);
  }, [isMaster, myKidKey]);
  useEffect(() => {
    if (!isMaster && tab === "admin") setTab("home");
  }, [isMaster, tab]);

  // 위치 공유 반복 보고 (학생이 동의 + 학생 계정일 때만)
  useEffect(() => {
    if (isMaster || !myKidKey || !shareLoc || !loaded) return;
    if (!("geolocation" in navigator)) return;
    let stopped = false;
    const report = () => {
      navigator.geolocation.getCurrentPosition(
        (pos) => { if (!stopped) updateMyLocation(pos.coords); },
        () => {},
        { enableHighAccuracy: true, maximumAge: 60000, timeout: 15000 }
      );
    };
    report();
    const id = setInterval(report, 120000); // 2분마다
    return () => { stopped = true; clearInterval(id); };
  }, [isMaster, myKidKey, shareLoc, loaded]);

  const toggleShareLoc = () => {
    const next = !shareLoc;
    if (next) {
      if (!("geolocation" in navigator)) { showToast("이 기기는 위치를 지원하지 않아요"); return; }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setShareLoc(true);
          try { localStorage.setItem("studybuddy-shareloc", "1"); } catch {}
          updateMyLocation(pos.coords);
          showToast("위치 공유를 켰어요");
        },
        () => showToast("위치 권한이 필요해요. 브라우저 설정에서 허용해 주세요"),
        { enableHighAccuracy: true, timeout: 15000 }
      );
    } else {
      setShareLoc(false);
      try { localStorage.setItem("studybuddy-shareloc", "0"); } catch {}
      showToast("위치 공유를 껐어요");
    }
  };

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const onResize = () => setKbOpen(window.innerHeight - vv.height > 150);
    vv.addEventListener("resize", onResize);
    vv.addEventListener("scroll", onResize);
    return () => {
      vv.removeEventListener("resize", onResize);
      vv.removeEventListener("scroll", onResize);
    };
  }, []);

  // ───────── 동기화 엔진 ─────────
  // 모든 변경은 "작업(op) = (이전 데이터) => 다음 데이터" 함수로 대기열에 쌓인다.
  // 저장할 때는 트랜잭션 안에서 서버 최신본을 읽고 그 위에 대기 작업을 다시 적용해 쓴다.
  //   → 다른 기기의 변경을 덮어쓰지 않음 (동시 입력해도 둘 다 반영)
  // 화면은 항상 "서버 최신본 + 아직 저장 안 된 작업"으로 그린다.
  //   → 저장 대기 중에 다른 기기 변경이 들어와도 내 입력이 사라지지 않음
  const serverData = useRef(null);         // 마지막으로 확인한 서버 데이터(정규화됨)
  const serverRev = useRef(-1);            // 그 데이터의 판번호(_rev)
  const pendingOps = useRef([]);           // [{ id, fn }] 아직 서버 반영이 확인되지 않은 작업
  const committedIds = useRef(new Set());  // 스냅샷에서 서버 반영이 확인된 작업 id (화면 중복 적용 방지)
  const saving = useRef(false);
  const saveTimer = useRef(null);
  const retryCount = useRef(0);
  // 서버에서 실제 데이터를 확인했는지 (캐시/오프라인 상태에서 타이머 자동종료 등을 막기 위함)
  const hydrated = useRef(false);
  // 지금까지 확인한 가장 높은 앱 버전 (문서에 기록해 구버전 기기에 알림)
  const latestVerRef = useRef(APP_VERSION);
  // 저장자 이름 (예약된 저장이 옛 렌더의 값을 쓰지 않도록 참조로 보관)
  const writerRef = useRef("?");
  writerRef.current = currentUser?.name || "?";

  const visibleOps = () => pendingOps.current.filter((op) => !committedIds.current.has(op.id));
  // 서버 최신본 위에 대기 작업을 얹어 화면 갱신
  const rebuildView = () => {
    if (serverData.current) setData(applyOps(serverData.current, visibleOps()));
  };

  const scheduleSave = (delay = 600) => {
    if (!FB_CONFIGURED || saveTimer.current) return;
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null;
      flushSave();
    }, delay);
  };

  // 변경 요청: 화면에 즉시 반영하고 저장 대기열에 넣는다
  const mutate = (fn) => {
    const op = { id: `op${Date.now()}${Math.random().toString(36).slice(2, 8)}`, at: Date.now(), fn };
    pendingOps.current.push(op);
    setData((prev) => runOp(op, prev));
    scheduleSave();
  };

  // 실제 저장: 트랜잭션으로 "서버 최신본 + 대기 작업"을 원자적으로 기록
  const flushSave = async () => {
    if (saving.current) return; // 저장 중이면 끝난 뒤 이어서 처리
    const ops = pendingOps.current.slice();
    if (ops.length === 0) return;
    saving.current = true;
    let retryDelay = null;
    try {
      let blocked = false;
      const written = await runTransaction(db, async (tx) => {
        blocked = false;
        const snap = await tx.get(DOC_REF);
        const raw = snap.exists() ? snap.data() : null;
        const base = normalizeDoc(raw);
        const next = applyOps(base, ops);
        // 사고 방지: 내용이 있던 데이터를 "빈 데이터"로 만드는 저장은 거부
        if (raw && !looksEmptyData(base) && looksEmptyData(next)) { blocked = true; return null; }
        const docLatest = raw?._latestVer;
        const out = {
          ...stripSession(next),
          _rev: (raw?._rev || 0) + 1,
          _updatedAt: Date.now(),
          _writer: writerRef.current,
          _writerVer: APP_VERSION, // 어느 버전이 마지막으로 썼는지 (버전 섞임 감지용)
          // 지금까지 본 것 중 가장 높은 버전 → 구버전 기기가 이 값을 보고 업데이트 안내를 띄움
          _latestVer: docLatest && verGt(docLatest, APP_VERSION) ? docLatest : APP_VERSION,
          _lastOps: ops.map((o) => o.id), // 이 저장에 포함된 작업 (다른 스냅샷과 중복 적용 방지)
        };
        tx.set(DOC_REF, out);
        return out;
      });
      // 저장했거나(성공) 차단했거나 → 이번 작업들은 대기열에서 제거
      const doneIds = new Set(ops.map((o) => o.id));
      pendingOps.current = pendingOps.current.filter((o) => !doneIds.has(o.id));
      doneIds.forEach((id) => committedIds.current.delete(id));
      if (blocked) {
        console.warn("빈 데이터로 덮어쓰려는 저장을 차단했습니다.");
        setSaveBlocked(true);
      } else if (written && written._rev > serverRev.current) {
        serverData.current = normalizeDoc(written);
        serverRev.current = written._rev;
      }
      rebuildView();
      retryCount.current = 0;
      setSaveError(false);
      setSaveErrCode("");
    } catch (e) {
      // 작업은 대기열에 그대로 남겨두고 잠시 후 재시도 (오프라인이면 연결 복구 시 자동 재시도)
      console.error("저장 실패:", e);
      const transient = e && ["unavailable", "deadline-exceeded", "aborted", "cancelled", "internal", "failed-precondition"].includes(e.code);
      if (transient) retryDelay = Math.min(30000, 800 * Math.pow(2, retryCount.current)); // 0.8s → … → 최대 30s
      retryCount.current += 1;
      if (!transient || retryCount.current > 3) {
        setSaveErrCode(e?.code || e?.message || "unknown");
        setSaveError(true);
      }
    } finally {
      saving.current = false;
      if (retryDelay != null) scheduleSave(retryDelay);
      else if (pendingOps.current.length > 0 && retryCount.current === 0) scheduleSave(); // 저장 중 새로 쌓인 작업
    }
  };

  // ① 실시간 구독: Firestore 문서가 바뀔 때마다 자동으로 화면 갱신
  useEffect(() => {
    // Firebase 연결 키가 아직 예시값이면 서버에 접속하지 않고 바로 화면을 띄움 (무한 로딩 방지)
    if (!FB_CONFIGURED) {
      setConnected(false);
      setLoaded(true);
      return;
    }

    const unsub = onSnapshot(
      DOC_REF,
      { includeMetadataChanges: true },
      (snap) => {
        // 캐시에서 온 스냅샷인지 구분. 캐시가 비어 있으면 서버에 데이터가 있어도 exists()=false 가 됨
        //   → "문서 없음"은 서버가 확인해 준 경우에만 믿는다.
        const fromCache = snap.metadata.fromCache;

        if (snap.exists()) {
          const parsed = snap.data();
          const rev = parsed._rev || 0;
          // 이 스냅샷에 이미 들어 있는 내 작업은 화면에 다시 얹지 않음
          (parsed._lastOps || []).forEach((id) => {
            if (pendingOps.current.some((o) => o.id === id)) committedIds.current.add(id);
          });
          if (rev >= serverRev.current) {
            serverData.current = normalizeDoc(parsed);
            serverRev.current = rev;
          }
          rebuildView();

          if (!fromCache) {
            hydrated.current = true;
            setSyncing(false);
            // 공유 문서에 기록된 "가장 최신 버전"과 비교 → 이 기기가 구버전이면 알림
            const docLatest = parsed._latestVer;
            const newest = docLatest && verGt(docLatest, APP_VERSION) ? docLatest : APP_VERSION;
            latestVerRef.current = newest;
            setUpdateAvailable(verGt(newest, APP_VERSION) ? newest : null);
            // 다른 기기가 구버전으로 접속해 있으면(트랜잭션 없이 덮어씀) 감지해서 알림
            const writerVer = parsed._writerVer;
            const writer = parsed._writer;
            if (writerVer && writerVer !== APP_VERSION && writer !== writerRef.current) {
              setStaleDevice({ ver: writerVer, who: writer || "다른 기기" });
            } else if (writerVer === APP_VERSION) {
              setStaleDevice(null);
            }
            if (!looksEmptyData(parsed)) saveLocalSafety(parsed); // 마지막 정상 데이터를 이 기기에 안전 사본으로 보관
            // 연결이 돌아왔으니 밀린 작업 저장
            if (pendingOps.current.length > 0) scheduleSave(0);
          } else {
            hydrated.current = false;
            setSyncing(true);
          }
        } else if (!fromCache) {
          // 서버가 "문서 없음"을 확인해 준 경우에만 최초 생성 (진짜 첫 실행). 트랜잭션이라 동시 생성돼도 안전
          runTransaction(db, async (tx) => {
            const s = await tx.get(DOC_REF);
            if (!s.exists()) tx.set(DOC_REF, { ...stripSession(DEFAULT_DATA), _rev: 1, _writerVer: APP_VERSION, _latestVer: APP_VERSION });
          }).catch((e) => console.error("초기 생성 실패:", e));
          serverData.current = normalizeDoc(null);
          serverRev.current = 0;
          rebuildView();
          hydrated.current = true;
          setSyncing(false);
        } else {
          // 캐시발 "문서 없음" → 아직 서버 응답 전일 뿐
          hydrated.current = false;
          setSyncing(true);
        }

        setConnected(!fromCache);
        setLoaded(true);
      },
      (err) => {
        console.error("실시간 연결 오류:", err);
        if (err && err.code === "permission-denied") {
          setRuleError(true); // 보안 규칙 만료/차단 → 안내 표시
        }
        hydrated.current = false;
        setConnected(false);
        setLoaded(true);
      }
    );
    // 6초 안에 응답이 없으면 화면만 띄움 (입력은 대기열에 쌓였다가 연결되면 저장됨)
    const t = setTimeout(() => setLoaded(true), 6000);
    return () => { clearTimeout(t); unsub(); };
  }, [resyncKey]);

  // 화면 복귀(절전 해제/탭 전환) 시: 구독을 다시 걸어 서버 상태를 재확인한다.
  // 저장은 트랜잭션으로 서버 최신본 위에 쓰므로 복귀 직후 입력해도 덮어쓰기 사고가 나지 않는다.
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "visible") {
        hydrated.current = false;
        setSyncing(true);
        setResyncKey((k) => k + 1);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const showToast = (msg) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  };

  const actor = () => currentUser?.name || "알 수 없음";
  const pushHistory = (prev, entry) =>
    [{ id: `h${now()}${rnd().toString(36).slice(2, 6)}`, at: now(), actor: actor(), ...entry }, ...prev.history].slice(0, 300);
  const pushHistoryAs = (prev, actorName, entry) =>
    [{ id: `h${now()}${rnd().toString(36).slice(2, 6)}`, at: now(), actor: actorName, ...entry }, ...prev.history].slice(0, 300);

  const updateProfile = (fn, logEntry) =>
    mutate((prev) => {
      const next = { ...prev, [activeKid]: fn(prev[activeKid]) };
      if (logEntry) next.history = pushHistory(prev, { kidKey: activeKid, ...logEntry });
      return next;
    });

  // 공부로그: 온 가족이 함께 보는 활동 피드 (사람이 읽기 쉬운 한 줄 메시지)
  // kind: "start" | "stop" | "buy" | "approve" | "done" 등, text: 완성된 문장
  const logActivity = (kind, text) =>
    mutate((prev) => ({
      ...prev,
      activityLog: [
        { id: `a${now()}${rnd().toString(36).slice(2, 6)}`, at: now(), actor: actor(), kidKey: activeKid, kind, text },
        ...(prev.activityLog || []),
      ].slice(0, 200),
    }));

  // 한줄 채팅: 온 가족이 같이 쓰는 대화 (최근 100개 보관)
  const sendChat = (text) => {
    const msg = (text || "").trim();
    if (!msg) return false;
    mutate((prev) => ({
      ...prev,
      chat: [
        {
          id: `c${now()}${rnd().toString(36).slice(2, 6)}`,
          at: now(),
          name: currentUser?.name || "알 수 없음",
          role: isMaster ? "master" : "student",
          kidKey: isMaster ? null : activeKid,
          text: msg.slice(0, 200),
        },
        ...(prev.chat || []),
      ].slice(0, 100),
    }));
    return true;
  };

  // 본인 메시지 또는 부모(관리자)는 삭제 가능
  const deleteChat = (id) => {
    mutate((prev) => {
      const target = (prev.chat || []).find((m) => m.id === id);
      if (!target) return prev;
      if (!isMaster && target.name !== currentUser?.name) return prev;
      return { ...prev, chat: (prev.chat || []).filter((m) => m.id !== id) };
    });
  };

  // 데이터 백업: 현재 데이터를 JSON 파일로 내려받기 (부모만)
  const exportBackup = () => {
    if (!isMaster) return;
    try {
      const payload = JSON.stringify({ _backup: "studybuddy", version: APP_VERSION, at: now(), data: stripSession(data) }, null, 2);
      const blob = new Blob([payload], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const d = new Date();
      a.href = url;
      a.download = `공부방백업_${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}_${pad2(d.getHours())}${pad2(d.getMinutes())}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast("백업 파일을 저장했어요");
    } catch (e) { showToast("백업 저장에 실패했어요"); }
  };

  // 데이터 백업 불러오기: 파일에서 복원 → 서버에도 반영 (부모만)
  const importBackup = (file) => {
    if (!isMaster || !file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const restored = parsed && parsed.data ? parsed.data : parsed;
        if (!restored || !restored.first || !restored.users) { showToast("백업 파일 형식이 올바르지 않아요"); return; }
        if (!window.confirm("지금 데이터를 이 백업으로 덮어씁니다. 계속할까요?")) return;
        setSaveBlocked(false);
        // 복구도 하나의 작업: 서버 데이터를 통째로 백업본으로 교체
        mutate(() => normalizeDoc(restored));
        showToast("백업을 불러왔어요");
      } catch (e) { showToast("백업 파일을 읽지 못했어요"); }
    };
    reader.readAsText(file);
  };

  // 관리자 화면에서 보여줄 안전 사본 정보 (렌더마다 읽지 않도록 메모)
  const safetySnap = useMemo(() => readLocalSafety(), [loaded, tab, data]);

  // 이 기기에 보관된 마지막 정상 데이터로 복구 (사고 직후 구제용)
  const restoreFromSafety = () => {
    if (!isMaster) return;
    const snap = readLocalSafety();
    if (!snap || !snap.data) { showToast("이 기기에 보관된 사본이 없어요"); return; }
    const when = new Date(snap.at).toLocaleString("ko-KR");
    if (!window.confirm(`이 기기에 보관된 ${when} 시점 데이터로 되돌립니다. 계속할까요?`)) return;
    setSaveBlocked(false);
    mutate(() => normalizeDoc(snap.data));
    showToast("사본으로 복구했어요");
  };

  // 위치 공유: 학생 기기가 자기 위치를 저장 (동의한 경우에만)
  const updateMyLocation = (coords) =>
    mutate((prev) => ({
      ...prev,
      locations: {
        ...(prev.locations || {}),
        [activeKid]: { lat: coords.latitude, lng: coords.longitude, acc: Math.round(coords.accuracy || 0), at: now(), name: currentUser?.name || "" },
      },
    }));

  const login = (name, pw) => {
    const user = data.users.find((u) => u.name === name.trim());
    const ok = !!user && user.pw === pw;
    const logId = `l${now()}${rnd().toString(36).slice(2, 6)}`;
    const at = now();
    mutate((prev) => ({
      ...prev,
      loginLogs: [{ id: logId, name: name.trim(), at, ok }, ...(prev.loginLogs || [])].slice(0, 200),
    }));
    if (ok) setSession(user.name);
    if (!ok) showToast("이름 또는 비밀번호가 올바르지 않아요");
    else showToast(`${user.name}님, 어서오세요`);
    return ok;
  };

  const signup = (name, pw) => {
    const n = (name || "").trim();
    if (!ALLOWED_KIDS.includes(n)) { showToast("등록된 학생만 가입할 수 있어요"); return false; }
    if (!/^\d{4}$/.test(pw)) return showToast("비밀번호는 숫자 4자리예요"), false;
    if (data.users.some((u) => u.name === n)) return showToast("이미 가입된 계정이에요. 로그인해 주세요"), false;
    mutate((prev) => {
      // 다른 기기에서 먼저 가입했다면 중복 생성하지 않음
      if (prev.users.some((u) => u.name === n)) return prev;
      return {
        ...prev,
        users: [...prev.users, { name: n, pw, role: "student", createdAt: now() }],
        loginLogs: [{ id: `l${now()}`, name: n, at: now(), ok: true }, ...(prev.loginLogs || [])].slice(0, 200),
        history: pushHistoryAs(prev, n, { kidKey: null, action: "회원가입", detail: `"${n}" 계정 생성` }),
      };
    });
    setSession(n);
    showToast(`${n}님, 가입 완료`);
    return true;
  };

  const logout = () => setSession(null);

  const resetUserPw = (name) => {
    mutate((prev) => ({
      ...prev,
      users: prev.users.map((u) => (u.name === name ? { ...u, pw: RESET_PW } : u)),
      history: pushHistory(prev, { kidKey: null, action: "비번 초기화", detail: `"${name}"의 비밀번호를 ${RESET_PW}으로 초기화` }),
    }));
    showToast(`"${name}" 비밀번호 초기화 완료`);
  };

  const findConflict = (time, duration, excludeId = null) => {
    if (!time) return null;
    const s = toMin(time);
    const e = s + (duration || 1);
    return (
      profile.todos.find((t) => {
        if (t.id === excludeId || !t.time || !isSameDay(t.createdAt, targetDate)) return false;
        const ts = toMin(t.time);
        const te = ts + (t.duration || 1);
        return s < te && ts < e;
      }) || null
    );
  };

  const addTodo = (text, subject, pts, time, duration) => {
    const conflict = findConflict(time, duration);
    if (conflict) { showToast(`${fmtRange(conflict)} "${conflict.text}"와 시간이 겹쳐요`); return false; }
    const isToday = isSameDay(targetDate, now());
    const createdAt = isToday ? now() : targetDate;
    updateProfile(
      (p) => ({
        ...p,
        todos: [
          { id: `t${now()}`, text, subject, pts, time: time || null, duration: time ? duration : null, studentDone: false, done: false, createdAt, doneAt: null },
          ...p.todos,
        ],
      }),
      { action: "추가", detail: `${!isToday ? `[${new Date(targetDate).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" })}] ` : ""}"${text}"${time ? ` (${time}~${addMin(time, duration)}, ${duration}분)` : ""} · ${SUBJECTS.find((s) => s.id === subject)?.label} · ${pts}P` }
    );
    showToast("할 일을 추가했어요");
    return true;
  };

  const editTodo = (id, newText, newTime, newDuration) => {
    const target = profile.todos.find((t) => t.id === id);
    if (!target) return false;
    const conflict = newTime ? findConflict(newTime, newDuration, id) : null;
    if (conflict) { showToast(`${fmtRange(conflict)} "${conflict.text}"와 시간이 겹쳐요`); return false; }
    const next = { time: newTime || null, duration: newTime ? newDuration : null };
    const changes = [];
    if (target.text !== newText) changes.push(`내용 "${target.text}" → "${newText}"`);
    if ((target.time || "") !== (next.time || "") || (target.duration || 0) !== (next.duration || 0)) {
      changes.push(`시간 ${fmtRange(target)} → ${fmtRange(next)}`);
    }
    if (changes.length === 0) return true;
    updateProfile(
      (p) => ({ ...p, todos: p.todos.map((t) => (t.id === id ? { ...t, text: newText, ...next } : t)) }),
      { action: "수정", detail: changes.join(", ") }
    );
    showToast("수정했어요");
    return true;
  };

  const toggleStudent = (id) => {
    const target = profile.todos.find((t) => t.id === id);
    if (!target) return;
    if (target.done) { showToast("부모 확인이 끝난 항목이에요"); return; }
    const nowChecked = !target.studentDone;
    updateProfile(
      (p) => ({ ...p, todos: p.todos.map((t) => (t.id === id ? { ...t, studentDone: nowChecked } : t)) }),
      { action: nowChecked ? "1차 완료" : "1차 취소", detail: `"${target.text}"${nowChecked ? " — 부모 확인 대기" : ""}` }
    );
    if (nowChecked) {
      buzz(BUZZ_TAP);
      logActivity("done", `${theme.realName}님이 "${target.text}"을(를) 완료했습니다 (부모 확인 대기)`);
      showToast("1차 완료 — 부모 확인 대기");
    }
  };

  const toggleParent = (id) => {
    if (!isMaster) { showToast("2차 확인은 부모(관리자)만 가능해요"); return; }
    const target = profile.todos.find((t) => t.id === id);
    if (!target) return;
    if (!target.done && !target.studentDone) { showToast("학생 1차 체크가 먼저 필요해요"); return; }
    const approve = !target.done;
    updateProfile(
      (p) => ({
        ...p,
        todos: p.todos.map((t) => (t.id === id ? { ...t, done: approve, doneAt: approve ? now() : null } : t)),
        points: Math.max(0, p.points + (approve ? target.pts : -target.pts)),
      }),
      { action: approve ? "2차 승인" : "2차 승인 취소", detail: approve ? `"${target.text}" (+${target.pts}P 지급)` : `"${target.text}" (승인 취소 · ${target.pts}P 반납)` }
    );
    if (approve) buzz([80, 50, 80]);
    if (approve) logActivity("approve", `${currentUser.name}님이 ${theme.realName}님의 "${target.text}"을(를) 승인했습니다 (+${target.pts}P)`);
    else logActivity("cancel", `${currentUser.name}님이 ${theme.realName}님의 "${target.text}" 승인을 취소했습니다 (${target.pts}P 반납)`);
    showToast(approve ? `승인 완료 · +${target.pts}P` : `승인 취소 · ${target.pts}P 반납`);
  };

  const deleteTodo = (id) => {
    const target = profile.todos.find((t) => t.id === id);
    if (target?.done && !isMaster) { showToast("부모 확인이 끝난 항목은 부모님만 지울 수 있어요"); return; }
    updateProfile(
      (p) => ({ ...p, todos: p.todos.filter((t) => t.id !== id) }),
      { action: "삭제", detail: `"${target?.text || ""}"${target?.done ? " (승인 완료 항목)" : target?.studentDone ? " (1차 완료 항목)" : ""}` }
    );
  };

  const addReward = (name, cost) => {
    if (!isMaster) return showToast("부모(관리자)만 보상을 추가할 수 있어요"), false;
    updateProfile(
      (p) => ({ ...p, rewards: [...p.rewards, { id: `r${now()}`, name, cost }] }),
      { action: "보상 추가", detail: `"${name}" (${cost}P)` }
    );
    showToast("보상을 추가했어요");
    return true;
  };
  const deleteReward = (id) => {
    if (!isMaster) return;
    const target = profile.rewards.find((r) => r.id === id);
    updateProfile(
      (p) => ({ ...p, rewards: p.rewards.filter((r) => r.id !== id) }),
      { action: "보상 삭제", detail: `"${target?.name || ""}"` }
    );
  };
  const editReward = (id, name, cost) => {
    if (!isMaster) return false;
    const target = profile.rewards.find((r) => r.id === id);
    if (!target) return false;
    const changes = [];
    if (target.name !== name) changes.push(`이름 "${target.name}" → "${name}"`);
    if (target.cost !== cost) changes.push(`포인트 ${target.cost}P → ${cost}P`);
    if (changes.length === 0) return true;
    updateProfile(
      (p) => ({ ...p, rewards: p.rewards.map((r) => (r.id === id ? { ...r, name, cost } : r)) }),
      { action: "보상 수정", detail: changes.join(", ") }
    );
    showToast("보상을 수정했어요");
    return true;
  };
  const buyReward = (reward) => {
    if (profile.points < reward.cost) {
      showToast("교환할 포인트가 부족합니다");
      return false;
    }
    updateProfile(
      (p) => {
        if (p.points < reward.cost) return p;
        return {
          ...p,
          points: p.points - reward.cost,
          purchases: [{ id: `p${now()}`, name: reward.name, cost: reward.cost, at: now() }, ...p.purchases],
        };
      },
      { action: "보상 교환", detail: `"${reward.name}" (-${reward.cost}P)` }
    );
    buzz([100, 60, 100, 60, 200]);
    logActivity("buy", `${theme.realName}님이 ${reward.cost}포인트를 ${reward.name}(으)로 교환했습니다`);
    showToast(`'${reward.name}' 교환 완료`);
    return true;
  };

  // 보유 교환권 사용 처리 (관리자만): 해당 보상 이름의 사용 개수를 1 늘림
  const useOwnedReward = (rewardName) => {
    if (!isMaster) { showToast("보유 개수 차감은 부모(관리자)만 가능해요"); return; }
    updateProfile(
      (p) => {
        const purchasedCount = (p.purchases || []).filter((x) => x.name === rewardName).length;
        const usedCount = (p.usedRewards && p.usedRewards[rewardName]) || 0;
        if (usedCount >= purchasedCount) return p; // 남은 게 없으면 변화 없음
        return { ...p, usedRewards: { ...(p.usedRewards || {}), [rewardName]: usedCount + 1 } };
      },
      { action: "보상 사용", detail: `"${rewardName}" 1개 사용 처리` }
    );
    logActivity("use", `${currentUser.name}님이 ${theme.realName}님의 "${rewardName}" 1개를 사용 처리했습니다`);
    showToast(`"${rewardName}" 1개 차감했어요`);
  };

  // 사용하지 않은 교환권을 취소하고 포인트로 환불
  const refundOwnedReward = (rewardName) => {
    const list = profile.purchases || [];
    const usedCount = (profile.usedRewards && profile.usedRewards[rewardName]) || 0;
    const ownedCount = list.filter((x) => x.name === rewardName).length;
    // 사용하지 않은 수량이 남아 있어야 환불 가능
    if (ownedCount - usedCount <= 0) { showToast("환불할 수 있는 교환권이 없어요"); return; }
    const idx = list.findIndex((x) => x.name === rewardName); // purchases는 최신순 → 가장 최근 것부터 취소
    if (idx === -1) { showToast("환불할 수 있는 교환권이 없어요"); return; }
    const refunded = list[idx].cost;
    const targetId = list[idx].id;

    updateProfile(
      (p) => {
        const cur = p.purchases || [];
        const i = cur.findIndex((x) => x.id === targetId);
        if (i === -1) return p;
        return {
          ...p,
          points: (p.points || 0) + refunded,
          purchases: [...cur.slice(0, i), ...cur.slice(i + 1)],
        };
      },
      { action: "보상 환불", detail: `"${rewardName}" 1개 교환 취소 (+${refunded}P 반환)` }
    );
    logActivity("refund", `${theme.realName}님이 "${rewardName}" 교환을 취소했습니다 (+${refunded}P 반환)`);
    showToast(`"${rewardName}" 취소 · +${refunded}P 반환`);
  };

  // 사용 처리 취소(되돌리기): 사용 개수를 1 줄임
  const undoUsedReward = (rewardName) => {
    if (!isMaster) return;
    updateProfile(
      (p) => {
        const usedCount = (p.usedRewards && p.usedRewards[rewardName]) || 0;
        if (usedCount <= 0) return p;
        return { ...p, usedRewards: { ...(p.usedRewards || {}), [rewardName]: usedCount - 1 } };
      },
      { action: "보상 사용 취소", detail: `"${rewardName}" 사용 1개 복구` }
    );
    showToast(`"${rewardName}" 1개 복구했어요`);
  };

  // 특별 포인트: 부모(관리자)가 항목을 체크하면 선택한 날짜로 20P 지급, 해제하면 회수
  const toggleBonus = (itemId, dayMs = todayStartMs()) => {
    if (!isMaster) { showToast("특별 포인트는 부모(관리자)만 줄 수 있어요"); return; }
    const item = BONUS_ITEMS.find((b) => b.id === itemId);
    if (!item) return;
    const isTodayPick = isSameDay(dayMs, now());
    const stampAt = isTodayPick ? now() : dayMs; // 오늘이면 현재시각, 다른 날이면 그 날 자정으로 기록
    const dayTag = isTodayPick ? "" : `[${new Date(dayMs).toLocaleDateString("ko-KR", { month: "numeric", day: "numeric" })}] `;
    const already = (profile.bonuses || []).some((b) => b.itemId === itemId && isSameDay(b.at, dayMs));
    updateProfile(
      (p) => {
        const list = p.bonuses || [];
        if (already) {
          return {
            ...p,
            bonuses: list.filter((b) => !(b.itemId === itemId && isSameDay(b.at, dayMs))),
            points: Math.max(0, p.points - BONUS_PTS),
          };
        }
        return {
          ...p,
          bonuses: [{ id: `bn${now()}${rnd().toString(36).slice(2, 5)}`, itemId, pts: BONUS_PTS, at: stampAt }, ...list],
          points: p.points + BONUS_PTS,
        };
      },
      already
        ? { action: "특별포인트 취소", detail: `${dayTag}"${item.label}" (${BONUS_PTS}P 반납)` }
        : { action: "특별포인트", detail: `${dayTag}"${item.label}" (+${BONUS_PTS}P 지급)` }
    );
    logActivity(
      already ? "cancel" : "bonus",
      already
        ? `${currentUser.name}님이 ${theme.realName}님의 ${dayTag}특별포인트 "${item.label}"을(를) 취소했습니다 (${BONUS_PTS}P 반납)`
        : `${currentUser.name}님이 ${theme.realName}님에게 ${dayTag}특별포인트 "${item.label}"을(를) 주었습니다 (+${BONUS_PTS}P)`
    );
    showToast(already ? `특별포인트 취소 · ${BONUS_PTS}P 반납` : `특별포인트 +${BONUS_PTS}P 지급`);
  };

  // 관리자: 특정 학생을 지정해 특별 포인트 부여 (현재 선택 프로필과 무관하게 동작)
  // 포인트·특별포인트기록·변경이력·공부로그를 한 번에 반영
  const awardBonusToKid = (kidKey, { itemId = null, label, pts }) => {
    if (!isMaster) { showToast("특별 포인트는 부모(관리자)만 줄 수 있어요"); return false; }
    const th = THEMES[kidKey];
    if (!th) return false;
    const amount = Math.round(Number(pts) || 0);
    if (!label || !amount) { showToast("항목과 포인트를 확인해 주세요"); return false; }
    const stamp = now();
    const actorName = currentUser?.name || "관리자";
    mutate((prev) => {
      const target = prev[kidKey];
      if (!target) return prev;
      // 프리셋(itemId)인데 오늘 이미 지급됐으면 중복 방지
      if (itemId) {
        const dup = (target.bonuses || []).some((b) => b.itemId === itemId && isSameDay(b.at, stamp));
        if (dup) return prev;
      }
      const nextProfile = {
        ...target,
        points: Math.max(0, (target.points || 0) + amount),
        bonuses: [{ id: `bn${stamp}${rnd().toString(36).slice(2, 5)}`, itemId, pts: amount, at: stamp, label }, ...(target.bonuses || [])],
      };
      const histEntry = {
        id: `h${stamp}${rnd().toString(36).slice(2, 6)}`, at: stamp, actor: actorName,
        kidKey, action: amount >= 0 ? "특별포인트" : "특별포인트 회수",
        detail: `"${label}" (${amount >= 0 ? "+" : ""}${amount}P 지급)`,
      };
      const actEntry = {
        id: `a${stamp}${rnd().toString(36).slice(2, 6)}`, at: stamp, actor: actorName,
        kidKey, kind: "bonus",
        text: `${actorName}님이 ${th.realName}님에게 특별포인트 "${label}"을(를) 주었습니다 (${amount >= 0 ? "+" : ""}${amount}P)`,
      };
      return {
        ...prev,
        [kidKey]: nextProfile,
        history: [histEntry, ...prev.history].slice(0, 300),
        activityLog: [actEntry, ...(prev.activityLog || [])].slice(0, 200),
      };
    });
    buzz([80, 50, 80]);
    showToast(`${th.realName} · ${label} ${amount >= 0 ? "+" : ""}${amount}P`);
    return true;
  };

  // 관리자: 특정 학생의 포인트 회수(차감). 보유보다 크면 0까지만 회수.
  const deductPointsFromKid = (kidKey, { reason, pts }) => {
    if (!isMaster) { showToast("포인트 회수는 부모(관리자)만 할 수 있어요"); return false; }
    const th = THEMES[kidKey];
    if (!th) return false;
    const amount = Math.abs(Math.round(Number(pts) || 0));
    if (!reason || !amount) { showToast("사유와 포인트를 확인해 주세요"); return false; }
    const expectedTaken = Math.min(data[kidKey]?.points || 0, amount); // 0 밑으로는 회수되지 않음
    const stamp = now();
    const actorName = currentUser?.name || "관리자";
    mutate((prev) => {
      const target = prev[kidKey];
      if (!target) return prev;
      const before = target.points || 0;
      const taken = Math.min(before, amount); // 실제 회수된 양(0 밑으로는 안 감)
      const nextProfile = {
        ...target,
        points: Math.max(0, before - amount),
        bonuses: [{ id: `bn${stamp}${rnd().toString(36).slice(2, 5)}`, itemId: null, pts: -taken, at: stamp, label: reason }, ...(target.bonuses || [])],
      };
      const histEntry = {
        id: `h${stamp}${rnd().toString(36).slice(2, 6)}`, at: stamp, actor: actorName,
        kidKey, action: "포인트 회수", detail: `"${reason}" (-${taken}P 회수)`,
      };
      const actEntry = {
        id: `a${stamp}${rnd().toString(36).slice(2, 6)}`, at: stamp, actor: actorName,
        kidKey, kind: "cancel",
        text: `${actorName}님이 ${th.realName}님의 포인트를 회수했습니다 · "${reason}" (-${taken}P)`,
      };
      return {
        ...prev,
        [kidKey]: nextProfile,
        history: [histEntry, ...prev.history].slice(0, 300),
        activityLog: [actEntry, ...(prev.activityLog || [])].slice(0, 200),
      };
    });
    showToast(`${th.realName} · ${reason} -${expectedTaken}P 회수`);
    return true;
  };

  // 관리자: 특정 학생의 보유 포인트를 0으로 초기화
  const resetPointsForKid = (kidKey) => {
    if (!isMaster) { showToast("포인트 초기화는 부모(관리자)만 할 수 있어요"); return false; }
    const th = THEMES[kidKey];
    if (!th) return false;
    const stamp = now();
    const actorName = currentUser?.name || "관리자";
    mutate((prev) => {
      const target = prev[kidKey];
      if (!target) return prev;
      const before = target.points || 0;
      if (before === 0) return prev;
      const nextProfile = {
        ...target,
        points: 0,
        bonuses: [{ id: `bn${stamp}${rnd().toString(36).slice(2, 5)}`, itemId: null, pts: -before, at: stamp, label: "포인트 초기화" }, ...(target.bonuses || [])],
      };
      const histEntry = {
        id: `h${stamp}${rnd().toString(36).slice(2, 6)}`, at: stamp, actor: actorName,
        kidKey, action: "포인트 초기화", detail: `보유 포인트 ${before}P → 0P`,
      };
      const actEntry = {
        id: `a${stamp}${rnd().toString(36).slice(2, 6)}`, at: stamp, actor: actorName,
        kidKey, kind: "cancel",
        text: `${actorName}님이 ${th.realName}님의 보유 포인트를 초기화했습니다 (${before}P → 0P)`,
      };
      return {
        ...prev,
        [kidKey]: nextProfile,
        history: [histEntry, ...prev.history].slice(0, 300),
        activityLog: [actEntry, ...(prev.activityLog || [])].slice(0, 200),
      };
    });
    showToast(`${th.realName} 포인트를 초기화했어요`);
    return true;
  };

  const startTimer = (subject) => {
    const subjLabel = SUBJECTS.find((s) => s.id === subject)?.label;
    buzz(BUZZ_TAP);
    setBreakUntil(null);   // 휴식 중이었다면 바로 해제
    setLastSession(null);  // 새 세션 시작 → "이어서 하기" 숨김
    updateProfile((p) => ({ ...p, timerActive: { subject, startAt: now() } }), null);
    logActivity("start", `${theme.realName}님이 ${subjLabel} 공부를 시작했습니다`);
    showToast(`${subjLabel} 타이머 시작`);
  };

  // auto=true 이면 자동 종료(50분 도달 또는 앱 복귀 시 초과 감지)
  // silent=true 이면 화면 알림 없이 기록만 (부모 기기에서 아이 타이머를 대신 종료할 때)
  const stopTimer = (auto = false, silent = false) => {
    const active = profile.timerActive;
    if (!active) return;
    if (!auto) {
      buzz(BUZZ_TAP);
      setLastSession({ subject: active.subject, at: Date.now() }); // 수동 종료도 이어서 하기 제공
    }
    const subjLabel = SUBJECTS.find((s) => s.id === active.subject)?.label;
    const rawMinutes = Math.round((Date.now() - active.startAt) / 60000);

    let minutes = rawMinutes;
    let capped = false;

    if (auto) {
      // 자동 종료: 무조건 50분으로 기록 (묻지 않음)
      minutes = Math.min(rawMinutes, SESSION_LIMIT_MIN);
      capped = rawMinutes > SESSION_LIMIT_MIN;
    } else if (rawMinutes > SESSION_LIMIT_MIN) {
      // 수동 종료인데 이미 50분을 넘겼다면 상한만 적용 (끄는 걸 잊은 경우)
      minutes = SESSION_LIMIT_MIN;
      capped = true;
    }

    const kidKey = activeKid;
    const stamp = now();
    const actorName = actor();
    const actText = minutes > 0
      ? `${theme.realName}님이 ${subjLabel} 공부를 ${auto ? "자동 종료했습니다" : "종료했습니다"} (${fmtDur(minutes)})`
      : `${theme.realName}님이 ${subjLabel} 타이머를 종료했습니다`;
    // 기록·이력·공부로그를 한 작업으로 처리하고, 서버에서 이미 다른 기기가 같은 세션을 종료했다면 아무것도 하지 않음
    // (아이 기기와 부모 기기가 동시에 자동 종료해도 기록이 한 번만 남음)
    mutate((prev) => {
      const p = prev[kidKey];
      if (!p?.timerActive || p.timerActive.startAt !== active.startAt) return prev;
      const next = {
        ...prev,
        [kidKey]: {
          ...p,
          timerActive: null,
          timerLogs: minutes > 0
            ? [{ id: `tm${stamp}`, subject: active.subject, minutes, at: stamp }, ...(p.timerLogs || [])]
            : (p.timerLogs || []),
        },
        activityLog: [
          { id: `a${stamp}${rnd().toString(36).slice(2, 6)}`, at: stamp, actor: actorName, kidKey, kind: "stop", text: actText },
          ...(prev.activityLog || []),
        ].slice(0, 200),
      };
      if (minutes > 0) {
        next.history = pushHistory(prev, {
          kidKey,
          action: auto ? "타이머 자동종료" : "타이머 기록",
          detail: `${subjLabel} ${fmtDur(minutes)}${capped ? ` (실제 ${fmtDur(rawMinutes)} → ${fmtDur(SESSION_LIMIT_MIN)} 상한 적용)` : ""}`,
        });
      }
      return next;
    });
    if (silent) return;
    showToast(minutes > 0
      ? (auto
          ? `${fmtDur(SESSION_LIMIT_MIN)} 자동 종료 · ${fmtDur(minutes)} 기록`
          : capped ? `${fmtDur(minutes)}으로 조정해 기록했어요` : `${subjLabel} ${fmtDur(minutes)} 기록`)
      : "1분 미만은 저장 안 돼요");
  };

  // ⏰ 50분 자동 종료 감시: 앱이 켜져 있는 동안 도달하면 즉시, 꺼졌다 돌아와도 초과분을 감지해 종료
  const autoStopLock = useRef(null);
  useEffect(() => {
    const active = profile.timerActive;
    if (!active || !hydrated.current) return;
    // 같은 세션을 여러 번 자동종료하지 않도록 잠금
    if (autoStopLock.current === active.startAt) return;

    const check = () => {
      const elapsedMin = (Date.now() - active.startAt) / 60000;
      if (elapsedMin >= SESSION_LIMIT_MIN) {
        autoStopLock.current = active.startAt;
        // 진동·휴식·이어하기 안내는 공부하는 학생 본인 기기에서만 (부모 기기는 조용히 기록만)
        const ownDevice = !isMaster && myKidKey === activeKid;
        if (ownDevice) {
          buzz(BUZZ_SESSION_END);            // 진동으로 알림 (소리 없음)
          setLastSession({ subject: active.subject, at: Date.now() }); // "이어서 하기"용
          setBreakUntil(Date.now() + BREAK_MIN * 60000); // 5분 휴식 시작
        }
        stopTimer(true, !ownDevice);
      }
    };
    check(); // 앱 복귀 직후 이미 초과했는지 먼저 확인
    const id = setInterval(check, 10000); // 10초마다 확인
    return () => clearInterval(id);
  }, [profile.timerActive, activeKid, loaded]);

  // 휴식 종료 감시: 5분이 지나면 진동으로 알리고 휴식 상태 해제
  useEffect(() => {
    if (!breakUntil) return;
    const id = setInterval(() => {
      if (Date.now() >= breakUntil) {
        buzz(BUZZ_BREAK_END);
        setBreakUntil(null);
      }
    }, 1000);
    return () => clearInterval(id);
  }, [breakUntil]);

  const weekStats = useMemo(() => computeStats(profile, startOfWeek(), now() + 1), [profile]);

  if (!loaded) {
    return (
      <div style={FONT} className="min-h-screen bg-stone-50 flex flex-col items-center justify-center gap-3 text-stone-400 text-sm">
        <FontLoader />
        <div className="w-8 h-8 rounded-full border-2 border-stone-200 border-t-stone-400 animate-spin" />
        실시간 서버에 연결 중…
      </div>
    );
  }

  if (!currentUser) return (
    <>
      <FontLoader />
      {updateAvailable && !updateDismissed && (
        <UpdatePrompt latest={updateAvailable} onDismiss={() => setUpdateDismissed(true)} />
      )}
      <AuthScreen login={login} signup={signup} toast={toast} connected={connected} />
    </>
  );

  return (
    <div style={FONT} className="min-h-screen bg-stone-50 text-stone-900">
      <FontLoader />
      {updateAvailable && !updateDismissed && (
        <UpdatePrompt latest={updateAvailable} onDismiss={() => setUpdateDismissed(true)} />
      )}
      <div className="max-w-md mx-auto min-h-screen flex flex-col relative">
        {/* ── 헤더 ── */}
        <header className={`sticky top-0 z-20 px-5 bg-stone-50/90 backdrop-blur-md border-b border-stone-100 overflow-hidden transition-all duration-200 ${
          kbOpen ? "max-h-0 py-0 border-transparent opacity-0 pointer-events-none" : "max-h-44 pt-4 pb-3"
        }`}>
          <div className="flex items-center justify-between mb-2.5 px-0.5">
            <div className="flex items-center gap-2">
              <div className={`w-1.5 h-1.5 rounded-full ${isMaster ? "bg-amber-400" : theme.bg}`}></div>
              <p className="text-xs font-bold text-stone-600">
                {currentUser.name}
                {isMaster && <span className="text-amber-500 ml-1.5 text-[10px] font-extrabold">부모</span>}
              </p>
            </div>
            <button onClick={logout} className="text-[11px] font-bold text-stone-400 py-1 px-2 active:text-stone-700">
              로그아웃
            </button>
          </div>
          {isMaster ? (
            <div className="flex gap-1.5">
              {Object.entries(THEMES).map(([key, t]) => {
                const active = kid === key;
                return (
                  <button
                    key={key}
                    onClick={() => setKid(key)}
                    className={`flex-1 h-13 py-2 rounded-2xl flex flex-col items-center justify-center transition-all active:scale-95 ${
                      active ? `${t.bg} text-white shadow-sm` : "bg-white border border-stone-100 text-stone-400"
                    }`}
                  >
                    <span className={`text-[10px] font-bold ${active ? "text-white/80" : "text-stone-400"}`}>
                      {t.name}·{t.grade}
                    </span>
                    <span className="text-sm font-extrabold leading-tight mt-0.5">{t.realName}</span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className={`h-13 py-2 rounded-2xl flex items-center justify-center ${theme.bg} text-white shadow-sm`}>
              <span className="text-[11px] font-bold text-white/80 mr-2">{theme.name}·{theme.grade}</span>
              <span className="text-base font-extrabold">{theme.realName}</span>
              <span className="text-[10px] font-bold text-white/70 ml-2">내 공부방</span>
            </div>
          )}
        </header>

        {/* ── 본문 ── */}
        <main className={`flex-1 px-5 overflow-y-auto ${kbOpen ? "pt-2 pb-6" : "pt-4 pb-24"}`}>
          {FB_CONFIGURED && connected && syncing && !saveBlocked && !saveError && (
            <div className="mb-3 rounded-2xl border border-stone-200 bg-stone-50 px-4 py-2 flex items-center gap-2">
              <span className="w-3 h-3 rounded-full border-2 border-stone-300 border-t-stone-500 animate-spin shrink-0"></span>
              <p className="text-[11px] font-bold text-stone-500">서버와 동기화 확인 중… 입력한 내용은 연결되면 자동 저장돼요.</p>
            </div>
          )}
          {FB_CONFIGURED && saveBlocked && (
            <div className="mb-3 rounded-2xl border-2 border-red-300 bg-red-50 px-4 py-2.5 flex items-start gap-2">
              <span className="text-sm shrink-0 mt-0.5">🛡️</span>
              <p className="text-[11px] font-bold text-red-700 leading-snug">
                데이터가 비어 보여서 <span className="font-extrabold">저장을 차단</span>했어요. 서버 데이터는 지켜졌습니다.
                앱을 완전히 껐다 다시 열어 주세요. 계속되면 관리자 → 백업에서 사본으로 복구하세요.
              </p>
            </div>
          )}
          {FB_CONFIGURED && updateAvailable && updateDismissed && (
            <button
              onClick={hardReload}
              className="mb-3 w-full rounded-2xl border-2 border-amber-400 bg-amber-50 px-4 py-2.5 flex items-center gap-2 active:scale-[0.99]"
            >
              <span className="text-sm shrink-0">🔄</span>
              <p className="flex-1 text-left text-[11px] font-bold text-amber-700 leading-snug">
                구버전({APP_VERSION})으로 쓰는 중이에요. 최신은 {updateAvailable} 입니다.
                <span className="font-extrabold"> 눌러서 새로고침</span>하세요.
              </p>
            </button>
          )}
          {FB_CONFIGURED && staleDevice && (
            <div className="mb-3 rounded-2xl border-2 border-orange-300 bg-orange-50 px-4 py-2.5 flex items-start gap-2">
              <span className="text-sm shrink-0 mt-0.5">📱</span>
              <p className="text-[11px] font-bold text-orange-700 leading-snug">
                다른 기기가 <span className="font-extrabold">구버전({staleDevice.ver})</span>으로 접속 중이에요
                {staleDevice.who ? ` (마지막 저장: ${staleDevice.who})` : ""}.
                그 기기가 옛 내용을 되돌려 쓸 수 있어요.
                <span className="font-extrabold"> 해당 기기를 완전히 닫았다가 다시 열어</span> 주세요.
              </p>
            </div>
          )}
          {FB_CONFIGURED && saveError && !saveBlocked && (
            <div className="mb-3 rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-2.5 flex items-start gap-2">
              <span className="text-sm shrink-0 mt-0.5">⚠️</span>
              <p className="text-[11px] font-bold text-amber-700 leading-snug">
                저장이 지연되고 있어요. 잠시 후 자동으로 다시 시도합니다.
                <span className="font-extrabold"> 계속 표시되면 새로고침</span>해 주세요.
                {saveErrCode ? <span className="font-normal"> (원인 코드: {saveErrCode})</span> : null}
              </p>
            </div>
          )}
          {FB_CONFIGURED && ruleError && (
            <div className="mb-3 rounded-2xl border-2 border-red-300 bg-red-50 px-4 py-2.5 flex items-start gap-2">
              <span className="text-sm shrink-0 mt-0.5">🔒</span>
              <p className="text-[11px] font-bold text-red-700 leading-snug">
                서버 접근이 거부됐어요(보안 규칙). Firestore "테스트 모드"는 30일 뒤 자동 차단됩니다.
                <span className="font-extrabold"> 배포 가이드 4장의 보안 규칙을 다시 게시</span>해 주세요.
              </p>
            </div>
          )}
          {FB_CONFIGURED && !connected && !ruleError && (
            <div className="mb-3 rounded-2xl border-2 border-amber-300 bg-amber-50 px-4 py-2.5 flex items-start gap-2">
              <span className="text-sm shrink-0 mt-0.5">⚠️</span>
              <p className="text-[11px] font-bold text-amber-700 leading-snug">
                서버에 연결되지 않았어요. 지금 화면은 최신이 아닐 수 있어요.
                <span className="font-extrabold"> 입력한 내용은 연결되면 자동 저장되지만, 앱을 닫으면 사라질 수 있어요.</span>
              </p>
            </div>
          )}
          {tab === "home" && <HomeTab theme={theme} profile={profile} stats={weekStats} toggleStudent={toggleStudent} toggleParent={toggleParent} goTab={setTab} setTargetDate={setTargetDate} startTimer={startTimer} stopTimer={stopTimer} isMaster={isMaster} activityLog={data.activityLog || []} shareLoc={shareLoc} toggleShareLoc={toggleShareLoc} toggleBonus={toggleBonus} targetDate={targetDate} chat={data.chat || []} sendChat={sendChat} deleteChat={deleteChat} currentUser={currentUser} breakUntil={breakUntil} setBreakUntil={setBreakUntil} lastSession={lastSession} />}
          {tab === "todo" && <TodoTab theme={theme} profile={profile} toggleStudent={toggleStudent} toggleParent={toggleParent} addTodo={addTodo} editTodo={editTodo} deleteTodo={deleteTodo} targetDate={targetDate} setTargetDate={setTargetDate} isMaster={isMaster} />}
          {tab === "shop" && <ShopTab theme={theme} profile={profile} buyReward={buyReward} addReward={addReward} deleteReward={deleteReward} editReward={editReward} isMaster={isMaster} useOwnedReward={useOwnedReward} undoUsedReward={undoUsedReward} refundOwnedReward={refundOwnedReward} />}
          {tab === "dash" && <DashTab theme={theme} profile={profile} />}
          {tab === "admin" && <AdminTab data={data} isMaster={isMaster} resetUserPw={resetUserPw} locations={data.locations || {}} exportBackup={exportBackup} importBackup={importBackup} connected={connected} awardBonusToKid={awardBonusToKid} deductPointsFromKid={deductPointsFromKid} resetPointsForKid={resetPointsForKid} restoreFromSafety={restoreFromSafety} safetySnap={safetySnap} />}
        </main>

        {toast && (
          <div className={`fixed left-1/2 -translate-x-1/2 z-30 w-max max-w-xs px-5 py-3 rounded-full bg-stone-800 text-white text-sm font-bold shadow-xl text-center ${
            kbOpen ? "top-6" : "bottom-24"
          }`}>
            {toast}
          </div>
        )}

        {/* ── 하단 탭 ── */}
        <nav className={`fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md z-20 bg-white/95 backdrop-blur-md border-t border-stone-100 px-2 pt-1.5 pb-3 transition-transform duration-200 ${
          kbOpen ? "translate-y-full pointer-events-none" : ""
        }`}>
          <div className="flex">
            {[
              { id: "home", label: "홈", icon: HomeIcon },
              { id: "todo", label: "할일", icon: CheckIcon },
              { id: "shop", label: "상점", icon: GiftIcon },
              { id: "dash", label: "통계", icon: ChartIcon },
              ...(isMaster ? [{ id: "admin", label: "관리자", icon: LockIcon }] : []),
            ].map((t) => {
              const active = tab === t.id;
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={`flex-1 h-14 rounded-2xl flex flex-col items-center justify-center gap-1 transition-all active:scale-95 ${
                    active ? theme.text : "text-stone-400"
                  }`}
                >
                  <Icon />
                  <span className={`text-[10px] ${active ? "font-extrabold" : "font-medium"}`}>{t.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    </div>
  );
}

// ── 아이콘 ──
const HomeIcon = () => <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9,22 9,12 15,12 15,22"/></svg>;
const CheckIcon = () => <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20,6 9,17 4,12"/></svg>;
const GiftIcon = () => <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20,12 20,22 4,22 4,12"/><rect x="2" y="7" width="20" height="5"/><line x1="12" y1="22" x2="12" y2="7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/></svg>;
const ChartIcon = () => <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>;
const LockIcon = () => <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>;
const ArrowLeftIcon = () => <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12,19 5,12 12,5"/></svg>;
const ArrowRightIcon = () => <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12,5 19,12 12,19"/></svg>;

// ═══════════ 로그인 / 회원가입 ═══════════
function AuthScreen({ login, signup, toast, connected }) {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [pw, setPw] = useState("");
  const [pickedKid, setPickedKid] = useState("");

  const submit = () => {
    if (mode === "login") {
      if (!name.trim() || pw.length < 4) return;
      const ok = login(name, pw);
      if (ok) { setName(""); setPw(""); } else setPw("");
    } else {
      if (!pickedKid || pw.length < 4) return;
      const ok = signup(pickedKid, pw);
      if (ok) { setPickedKid(""); setPw(""); } else setPw("");
    }
  };

  return (
    <div style={FONT} className="min-h-screen bg-stone-50 text-stone-900 flex items-center justify-center px-5">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center space-y-2 mb-8">
          <div className="w-14 h-14 mx-auto rounded-3xl bg-gradient-to-br from-sky-300 via-rose-300 to-emerald-300 flex items-center justify-center text-2xl shadow-sm">📚</div>
          <h1 className="text-3xl font-extrabold tracking-tight mt-3">우리집 공부방</h1>
          <p className="text-xs font-bold text-stone-400">함께 공부하고 포인트 모으기</p>
          <div className="flex items-center justify-center gap-1.5 pt-1">
            <span className={`w-1.5 h-1.5 rounded-full ${FB_CONFIGURED ? (connected ? "bg-emerald-400" : "bg-amber-400") : "bg-red-400"}`}></span>
            <span className="text-[10px] font-bold text-stone-400">
              {FB_CONFIGURED ? (connected ? "실시간 서버 연결됨" : "서버 연결 확인 중…") : "서버 미연결 (아래 안내 참고)"}
            </span>
          </div>
        </div>

        {!FB_CONFIGURED && (
          <div className="rounded-2xl border-2 border-red-200 bg-red-50 px-4 py-3">
            <p className="text-xs font-extrabold text-red-600 mb-1">⚠️ Firebase 연결이 아직 안 됐어요</p>
            <p className="text-[11px] text-red-500 leading-relaxed">
              지금은 각 기기에 임시 데이터만 보여, 다른 사람 기기와 내역이 공유되지 않아요.
              코드 상단 firebaseConfig에 본인 Firebase 연결 키를 넣고 다시 배포하면 실시간 공유가 켜집니다. (배포 가이드 3장 참고)
            </p>
          </div>
        )}

        <div className="bg-white rounded-full border border-stone-100 p-1.5 flex gap-1 shadow-sm">
          {[{ id: "login", label: "로그인" }, { id: "signup", label: "회원가입" }].map((m) => (
            <button
              key={m.id}
              onClick={() => { setMode(m.id); setPw(""); setName(""); setPickedKid(""); }}
              className={`flex-1 h-11 rounded-full text-sm font-bold transition-all active:scale-95 ${
                mode === m.id ? "bg-stone-800 text-white" : "text-stone-400"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className={`${card} p-6 space-y-4`}>
          {mode === "login" ? (
            <>
              <div>
                <label className={label}>이름 (ID)</label>
                <input value={name} onChange={(e) => setName(e.target.value)} placeholder="이름을 입력하세요" className={`w-full h-14 px-4 mt-2 text-base ${input}`} />
              </div>
              <div>
                <label className={label}>비밀번호</label>
                <input type="password" inputMode="numeric" maxLength={4} value={pw} onChange={(e) => setPw(e.target.value.replace(/[^0-9]/g, ""))} onKeyDown={(e) => e.key === "Enter" && submit()} placeholder="••••" className={`w-full h-14 px-4 mt-2 text-lg tracking-[0.5em] text-center ${input}`} />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className={label}>이름을 선택하세요</label>
                <div className="grid grid-cols-3 gap-2 mt-2">
                  {ALLOWED_KIDS.map((k) => (
                    <button key={k} onClick={() => setPickedKid(k)} className={`h-14 rounded-2xl border transition-all active:scale-95 text-sm font-bold ${
                      pickedKid === k ? "bg-stone-800 text-white border-transparent" : "bg-stone-50 border-stone-200 text-stone-600"
                    }`}>
                      {k}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className={label}>비밀번호 (숫자 4자리)</label>
                <input type="password" inputMode="numeric" maxLength={4} value={pw} onChange={(e) => setPw(e.target.value.replace(/[^0-9]/g, ""))} onKeyDown={(e) => e.key === "Enter" && submit()} placeholder="••••" className={`w-full h-14 px-4 mt-2 text-lg tracking-[0.5em] text-center ${input}`} />
              </div>
              <p className="text-[11px] text-stone-400 px-1 leading-relaxed">
                등록된 세 명(이서준·이주아·권휘)만 가입할 수 있어요. 부모(관리자)는 로그인만 가능합니다.
              </p>
            </>
          )}
          <button
            onClick={submit}
            disabled={mode === "login" ? (!name.trim() || pw.length < 4) : (!pickedKid || pw.length < 4)}
            className="w-full h-14 rounded-2xl bg-stone-800 text-white text-base font-extrabold transition-all active:scale-95 disabled:opacity-30"
          >
            {mode === "login" ? "로그인" : "가입하기"}
          </button>
        </div>

        {toast && (
          <div className="fixed bottom-10 left-1/2 -translate-x-1/2 z-30 w-max max-w-xs px-5 py-3 rounded-full bg-stone-800 text-white text-sm font-bold shadow-xl text-center">
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}

// ═══════════ 혼공 타이머 (컴팩트) ═══════════
function TimerWidget({ theme, profile, startTimer, stopTimer, breakUntil, setBreakUntil, lastSession }) {
  const [subject, setSubject] = useState("math");
  const [elapsed, setElapsed] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const active = profile.timerActive;

  useEffect(() => {
    if (!active) { setElapsed(0); return; }
    const tick = () => setElapsed(Math.floor((Date.now() - active.startAt) / 1000));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [active]);

  const ts = todayStartMs();
  const todayLogs = (profile.timerLogs || []).filter((l) => l.at >= ts);
  const bySubject = SUBJECTS.map((s) => ({
    ...s,
    minutes: todayLogs.filter((l) => l.subject === s.id).reduce((sum, l) => sum + l.minutes, 0),
  })).filter((s) => s.minutes > 0);
  const totalMin = todayLogs.reduce((sum, l) => sum + l.minutes, 0);
  const runningSubject = active ? SUBJECTS.find((s) => s.id === active.subject) : null;
  const runningMin = active ? Math.min(Math.floor(elapsed / 60), SESSION_LIMIT_MIN) : 0;
  const projectedTotal = totalMin + runningMin;

  // 전체 누적 혼공시간 (기록 전체 + 진행 중인 타이머)
  const lifetimeMin = (profile.timerLogs || []).reduce((sum, l) => sum + l.minutes, 0) + runningMin;
  const lifetimeHours = lifetimeMin / 60;
  const goalPct = Math.min(100, (lifetimeHours / STUDY_GOAL_HOURS) * 100);
  const fmtHours = (h) => (h >= 100 ? Math.round(h).toLocaleString() : h.toFixed(1));

  const fmtElapsed = (sec) => `${pad2(Math.floor(sec / 3600))}:${pad2(Math.floor((sec % 3600) / 60))}:${pad2(sec % 60)}`;
  // 자동 종료까지 남은 시간(초)
  const remainSec = active ? Math.max(0, SESSION_LIMIT_MIN * 60 - elapsed) : 0;

  // 휴식 남은 시간(초) — 1초마다 갱신
  const [breakLeft, setBreakLeft] = useState(0);
  useEffect(() => {
    if (!breakUntil) { setBreakLeft(0); return; }
    const tick = () => setBreakLeft(Math.max(0, Math.ceil((breakUntil - Date.now()) / 1000)));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [breakUntil]);

  // 연속 학습일 + 이번 주 목표 진행률
  const streak = useMemo(() => computeStreak(profile), [profile.timerLogs]);
  const weekMin = useMemo(() => weeklyStudyMin(profile), [profile.timerLogs]) + runningMin;
  const weekPct = Math.min(100, (weekMin / (WEEKLY_GOAL_HOURS * 60)) * 100);

  return (
    <div className={`${card} p-4`}>
      {/* 컴팩트 한 줄: 타이머 + 시작/종료 */}
      <div className="flex items-center gap-3">
        <div className={`flex-1 h-14 rounded-2xl flex items-center justify-center gap-2 ${active ? theme.bgSoft : "bg-stone-50"}`}>
          {active && <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse shrink-0"></span>}
          <span className={`text-2xl font-extrabold tabular-nums tracking-tight ${active ? theme.textDeep : "text-stone-300"}`}>
            {fmtElapsed(elapsed)}
          </span>
          {active && <span className={`text-xs font-bold ${runningSubject?.dot}`}>{runningSubject?.label}</span>}
        </div>
        {!active ? (
          <button onClick={() => startTimer(subject)} className={`h-14 px-6 rounded-2xl text-white text-sm font-extrabold active:scale-95 ${theme.bg}`}>
            시작
          </button>
        ) : (
          <button onClick={() => stopTimer(false)} className="h-14 px-6 rounded-2xl bg-stone-800 text-white text-sm font-extrabold active:scale-95">
            종료
          </button>
        )}
      </div>

      {/* 자동 종료까지 남은 시간 */}
      {active && (
        <div className="mt-2.5">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-bold text-stone-400">
              {SESSION_LIMIT_MIN}분 뒤 자동 종료
            </span>
            <span className={`text-[11px] font-extrabold tabular-nums ${remainSec <= 300 ? "text-amber-600" : theme.text}`}>
              {remainSec > 0 ? `${Math.floor(remainSec / 60)}분 ${pad2(remainSec % 60)}초 남음` : "종료 처리 중…"}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-stone-100 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-1000 ${remainSec <= 300 ? "bg-amber-400" : theme.bg}`}
              style={{ width: `${Math.min(100, (elapsed / (SESSION_LIMIT_MIN * 60)) * 100)}%` }}
            />
          </div>
          {remainSec <= 300 && remainSec > 0 && (
            <p className="text-[10px] font-bold text-amber-600 mt-1.5">
              곧 자동 종료돼요. 진동으로 알려드릴게요.
            </p>
          )}
        </div>
      )}

      {/* 쉬는 시간 (자동 종료 직후 5분) */}
      {!active && breakUntil && breakLeft > 0 && (
        <div className="mt-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-3">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] font-extrabold text-emerald-700">☕ 쉬는 시간</span>
            <span className="text-[13px] font-extrabold text-emerald-700 tabular-nums">
              {Math.floor(breakLeft / 60)}:{pad2(breakLeft % 60)}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-emerald-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-400 transition-all duration-1000"
              style={{ width: `${100 - (breakLeft / (BREAK_MIN * 60)) * 100}%` }}
            />
          </div>
          <div className="flex items-center gap-2 mt-2.5">
            <p className="flex-1 text-[10px] font-bold text-emerald-600 leading-snug">
              {BREAK_MIN}분 쉬고 다시 시작해요. 끝나면 진동으로 알려드려요.
            </p>
            <button
              onClick={() => setBreakUntil(null)}
              className="h-8 px-3 rounded-lg bg-white text-emerald-600 text-[10px] font-extrabold active:scale-95 shrink-0"
            >
              건너뛰기
            </button>
          </div>
        </div>
      )}

      {/* 이어서 하기 (방금 끝난 과목을 한 번에 다시 시작) */}
      {!active && lastSession && (!breakUntil || breakLeft <= 0) && (
        <button
          onClick={() => startTimer(lastSession.subject)}
          className={`mt-2.5 w-full h-11 rounded-2xl ${theme.bgSoft} ${theme.textDeep} text-xs font-extrabold active:scale-95 flex items-center justify-center gap-1.5`}
        >
          ▶ {SUBJECTS.find((s) => s.id === lastSession.subject)?.label} 이어서 하기
        </button>
      )}

      {/* 혼공 누적 목표 달성 현황 */}
      <div className="mt-2.5 pt-2.5 border-t border-stone-100">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[10px] font-bold text-stone-400 shrink-0">
            혼공목표 {STUDY_GOAL_HOURS.toLocaleString()}시간
          </span>
          <span className="text-[11px] font-bold text-stone-500 tabular-nums truncate">
            현재 <span className={`font-extrabold ${theme.text}`}>{fmtHours(lifetimeHours)}시간</span>
            <span className="text-stone-300 mx-1">·</span>
            달성률 <span className={`font-extrabold ${theme.text}`}>{goalPct.toFixed(2)}%</span>
          </span>
        </div>
        <div className="mt-1.5 h-1.5 rounded-full bg-stone-100 overflow-hidden">
          <div
            className={`h-full rounded-full ${theme.bg} transition-all duration-500`}
            style={{ width: `${Math.max(goalPct, lifetimeMin > 0 ? 0.5 : 0)}%` }}
          />
        </div>
      </div>

      {/* 연속 학습일 + 이번 주 목표 */}
      <div className="mt-2.5 pt-2.5 border-t border-stone-100 flex items-center gap-2.5">
        <div className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl shrink-0 ${streak > 0 ? "bg-orange-50" : "bg-stone-50"}`}>
          <span className="text-xs">{streak > 0 ? "🔥" : "💤"}</span>
          <span className={`text-[11px] font-extrabold tabular-nums ${streak > 0 ? "text-orange-600" : "text-stone-400"}`}>
            {streak > 0 ? `${streak}일 연속` : "오늘 시작!"}
          </span>
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-baseline justify-between gap-1">
            <span className="text-[10px] font-bold text-stone-400 shrink-0">이번 주 {WEEKLY_GOAL_HOURS}시간</span>
            <span className="text-[10px] font-bold text-stone-500 tabular-nums">
              <span className={`font-extrabold ${weekPct >= 100 ? "text-emerald-600" : theme.text}`}>{fmtDur(weekMin)}</span>
              {weekPct >= 100 ? " 달성! 🎉" : ` · ${Math.round(weekPct)}%`}
            </span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-stone-100 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${weekPct >= 100 ? "bg-emerald-400" : theme.bg}`}
              style={{ width: `${Math.max(weekPct, weekMin > 0 ? 1 : 0)}%` }}
            />
          </div>
        </div>
      </div>

      {/* 과목선택 + 오늘 누적 요약 (한 줄) */}
      <div className="flex items-center justify-between mt-3">
        {!active ? (
          <div className="flex gap-1 flex-wrap">
            {SUBJECTS.map((s) => (
              <button
                key={s.id}
                onClick={() => setSubject(s.id)}
                className={`h-7 px-2.5 rounded-full text-[11px] font-bold transition-all active:scale-95 ${
                  subject === s.id ? `${theme.bg} text-white` : `bg-stone-100 ${s.dot}`
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>
        ) : (
          <span className="text-xs font-bold text-stone-400">🔥 집중하는 중</span>
        )}
        <button onClick={() => setExpanded((v) => !v)} className="flex items-center gap-1.5 shrink-0 ml-2">
          <span className={label}>오늘</span>
          <span className={`text-sm font-extrabold ${theme.text}`}>{fmtDur(projectedTotal)}</span>
        </button>
      </div>

      {/* 펼치면 과목별 기록 */}
      {expanded && bySubject.length > 0 && (
        <div className="mt-3 pt-3 border-t border-stone-100 space-y-1.5">
          {bySubject.map((s) => (
            <div key={s.id} className="flex items-center justify-between text-xs">
              <span className={`font-bold ${s.dot}`}>● {s.label}</span>
              <span className="font-extrabold text-stone-600 tabular-nums">{fmtDur(s.minutes)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ═══════════ 업데이트 안내 (구버전 기기) ═══════════
function UpdatePrompt({ latest, onDismiss }) {
  const [busy, setBusy] = useState(false);
  const doReload = async () => { setBusy(true); await hardReload(); };
  return (
    <div style={FONT} className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-sm flex items-center justify-center px-6">
      <div className="w-full max-w-sm bg-white rounded-3xl p-6 space-y-4 shadow-xl">
        <div className="text-center space-y-2">
          <div className="w-14 h-14 mx-auto rounded-3xl bg-amber-400 flex items-center justify-center text-2xl">🔄</div>
          <h2 className="text-lg font-extrabold text-stone-800 mt-2">새 버전이 나왔어요</h2>
          <p className="text-xs font-bold text-stone-500 leading-relaxed">
            이 기기는 <span className="text-stone-700">{APP_VERSION}</span>,
            최신은 <span className="text-amber-600">{latest}</span> 이에요.
          </p>
        </div>
        <p className="text-[11px] text-stone-500 leading-relaxed bg-stone-50 rounded-2xl px-4 py-3">
          구버전으로 계속 쓰면 <span className="font-extrabold text-stone-700">다른 기기의 기록을 되돌려 쓸 수 있어요.</span>
          아래 버튼을 눌러 최신 버전으로 새로고침해 주세요. 타이머와 기록은 그대로 유지됩니다.
        </p>
        <button
          onClick={doReload}
          disabled={busy}
          className="w-full h-13 py-3.5 rounded-2xl bg-stone-800 text-white text-sm font-extrabold active:scale-95 disabled:opacity-50"
        >
          {busy ? "새로 받는 중…" : "최신 버전으로 새로고침"}
        </button>
        <button
          onClick={onDismiss}
          className="w-full h-10 text-[11px] font-bold text-stone-400 active:text-stone-600"
        >
          나중에 (권장하지 않음)
        </button>
      </div>
    </div>
  );
}

// ═══════════ 홈 탭 ═══════════
// ═══════════ 특별 포인트 패널 ═══════════
function BonusPanel({ theme, profile, isMaster, toggleBonus, targetDate, setTargetDate }) {
  const dayMs = targetDate;
  const isToday = isSameDay(dayMs, now());
  const d = new Date(dayMs);
  const dayLabel = isToday
    ? "오늘"
    : `${d.getMonth() + 1}.${d.getDate()}(${["일", "월", "화", "수", "목", "금", "토"][d.getDay()]})`;
  const dayBonuses = (profile.bonuses || []).filter((b) => isSameDay(b.at, dayMs));
  const isOn = (id) => dayBonuses.some((b) => b.itemId === id);
  const earned = dayBonuses.length * BONUS_PTS;

  return (
    <div className={`${card} px-4 py-3`}>
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-xs">✨</span>
          <span className="text-[11px] font-extrabold text-stone-600 shrink-0">특별 포인트</span>
          <span className={`text-[10px] font-extrabold px-1.5 py-0.5 rounded-md shrink-0 ${theme.bgSoft} ${theme.textDeep}`}>
            {dayLabel}
          </span>
          <span className="text-[10px] font-bold text-stone-400 shrink-0">각 +{BONUS_PTS}P</span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {earned > 0 && (
            <span className={`text-[11px] font-extrabold ${theme.text} tabular-nums`}>+{earned}P</span>
          )}
          {!isToday && (
            <button
              onClick={() => setTargetDate(todayStartMs())}
              className="text-[10px] font-bold text-stone-400 px-1.5 py-0.5 rounded-md bg-stone-100 active:scale-95"
            >
              오늘
            </button>
          )}
        </div>
      </div>

      <div className="space-y-1">
        {BONUS_ITEMS.map((item) => {
          const on = isOn(item.id);
          return (
            <button
              key={item.id}
              onClick={() => toggleBonus(item.id, dayMs)}
              className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl transition-all active:scale-[0.99] ${
                on ? theme.bgSoft : "bg-stone-50"
              }`}
            >
              <span className="text-[13px] shrink-0">{item.icon}</span>
              <span className={`flex-1 text-left text-[12px] font-bold truncate ${on ? theme.textDeep : "text-stone-500"}`}>
                {item.label}
              </span>
              <span
                className={`w-5 h-5 rounded-md shrink-0 flex items-center justify-center text-[11px] font-extrabold border ${
                  on ? `${theme.bg} border-transparent text-white` : "border-stone-200 bg-white text-transparent"
                }`}
              >
                ✓
              </span>
            </button>
          );
        })}
      </div>

      {!isMaster && (
        <p className="text-[10px] text-stone-400 mt-2 px-0.5">부모님이 체크해 주시면 포인트가 쌓여요</p>
      )}
    </div>
  );
}

function HomeTab({ theme, profile, stats, toggleStudent, toggleParent, goTab, setTargetDate, startTimer, stopTimer, isMaster, activityLog, shareLoc, toggleShareLoc, toggleBonus, targetDate, chat, sendChat, deleteChat, currentUser, breakUntil, setBreakUntil, lastSession }) {
  const todayIdx = (new Date().getDay() + 6) % 7;
  const [logOpen, setLogOpen] = useState(false);

  const week = useMemo(() => {
    const ws = startOfWeek();
    return DAY_LABELS.map((label, i) => {
      const ds = ws + i * 86400000;
      const list = profile.todos
        .filter((t) => isSameDay(t.createdAt, ds))
        .sort(byTime);
      return { label, ds, date: new Date(ds).getDate(), month: new Date(ds).getMonth() + 1, list, done: list.filter((t) => t.done).length };
    });
  }, [profile]);

  // 선택 날짜는 앱 전체 공용(targetDate) → 달력/특별포인트/할일이 항상 같은 날짜를 바라봄
  const selDay = useMemo(() => {
    const ds = targetDate;
    const d = new Date(ds);
    const list = profile.todos
      .filter((t) => isSameDay(t.createdAt, ds))
      .sort(byTime);
    return {
      ds,
      date: d.getDate(),
      month: d.getMonth() + 1,
      label: ["일", "월", "화", "수", "목", "금", "토"][d.getDay()],
      list,
      done: list.filter((t) => t.done).length,
    };
  }, [profile, targetDate]);

  const weekTitle = useMemo(() => {
    const f = new Date(week[0].ds);
    const l = new Date(week[6].ds);
    if (f.getMonth() === l.getMonth()) return `${f.getMonth() + 1}.${f.getDate()} - ${l.getDate()}`;
    return `${f.getMonth() + 1}.${f.getDate()} - ${l.getMonth() + 1}.${l.getDate()}`;
  }, [week]);

  const openTodoForDay = (ds) => { setTargetDate(ds); goTab("todo"); };

  return (
    <div className="space-y-3.5">
      <TimerWidget theme={theme} profile={profile} startTimer={startTimer} stopTimer={stopTimer} breakUntil={breakUntil} setBreakUntil={setBreakUntil} lastSession={lastSession} />

      {/* ── 특별 포인트 (부모만 체크 가능) ── */}
      <BonusPanel theme={theme} profile={profile} isMaster={isMaster} toggleBonus={toggleBonus} targetDate={targetDate} setTargetDate={setTargetDate} />

      {/* ── 컴팩트 포인트 바 ── */}
      <div className={`${card} p-4 flex items-center justify-between`}>
        <div className="flex items-center gap-3">
          <div className={`w-11 h-11 rounded-2xl ${theme.bg} flex items-center justify-center text-white text-lg font-extrabold shrink-0`}>
            {theme.realName[0]}
          </div>
          <div>
            <p className={label}>{theme.realName} 포인트</p>
            <p className="text-2xl font-extrabold tracking-tight tabular-nums leading-tight">
              {profile.points}<span className={`text-sm font-bold ml-0.5 ${theme.text}`}>P</span>
            </p>
          </div>
        </div>
        <div className="text-right shrink-0">
          <p className={label}>이번 주</p>
          <div className="flex items-center gap-2 mt-1">
            <div className="w-16 h-1.5 rounded-full bg-stone-100 overflow-hidden">
              <div className={`h-full rounded-full ${theme.bg}`} style={{ width: `${stats.rate}%` }} />
            </div>
            <span className={`text-sm font-extrabold ${theme.text} tabular-nums`}>{stats.rate}%</span>
          </div>
        </div>
      </div>

      {/* ── 주간 캘린더 ── */}
      <div className={`${card} p-4`}>
        <SectionLabel accent={theme.bg} right={<span className="text-[11px] font-bold text-stone-400 tabular-nums">{weekTitle}</span>}>
          이번 주
        </SectionLabel>
        <div className="grid grid-cols-7 gap-1 mt-3">
          {week.map((d, i) => {
            const active = isSameDay(d.ds, targetDate);
            const isToday = i === todayIdx;
            const allDone = d.list.length > 0 && d.done === d.list.length;
            return (
              <button
                key={i}
                onClick={() => setTargetDate(d.ds)}
                className={`h-16 rounded-2xl flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95 ${
                  active ? `${theme.bg} text-white` : isToday ? `bg-white border-2 ${theme.border}` : "bg-stone-50"
                }`}
              >
                <span className={`text-[10px] font-bold ${active ? "text-white/70" : "text-stone-400"}`}>{d.label}</span>
                <span className={`text-base font-extrabold tabular-nums leading-none ${active ? "text-white" : "text-stone-800"}`}>{d.date}</span>
                <span className={`text-[9px] font-bold tabular-nums ${
                  d.list.length === 0 ? active ? "text-white/40" : "text-stone-300"
                    : allDone ? (active ? "text-white" : theme.text) : active ? "text-white/90" : "text-stone-500"
                }`}>
                  {d.list.length === 0 ? "·" : allDone ? "✓" : `${d.done}/${d.list.length}`}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-4 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-sm font-extrabold text-stone-700">
              {selDay.month}.{selDay.date} <span className="text-stone-400 font-medium">({selDay.label})</span>
              <span className="text-stone-400 text-xs font-medium ml-1.5">{selDay.done}/{selDay.list.length}</span>
            </p>
            <button onClick={() => goTab("todo")} className={`flex items-center gap-1 text-xs font-bold ${theme.text} active:scale-95`}>
              전체 <ArrowRightIcon />
            </button>
          </div>
          {selDay.list.length === 0 ? (
            <p className="text-xs text-stone-400 py-2">이 날 등록된 할 일이 없어요.</p>
          ) : (
            selDay.list.map((t) => (
              <TodoItem key={t.id} todo={t} theme={theme} onStudent={toggleStudent} onParent={toggleParent} compact />
            ))
          )}
          <button
            onClick={() => openTodoForDay(selDay.ds)}
            className={`w-full h-11 rounded-2xl border border-dashed ${theme.border} ${theme.text} text-sm font-bold active:scale-95 mt-1`}
          >
            + {selDay.month}.{selDay.date}에 할 일 추가
          </button>
        </div>
      </div>

      {/* ── 한줄 채팅 ── */}
      <ChatBox theme={theme} chat={chat} sendChat={sendChat} deleteChat={deleteChat} isMaster={isMaster} currentUser={currentUser} />

      {/* ── 공부로그 (온 가족 활동 피드) ── */}
      <ActivityFeed theme={theme} activityLog={activityLog} open={logOpen} setOpen={setLogOpen} />

      {/* ── 진동 알림 설정 (기기별) ── */}
      <VibrateToggle theme={theme} />

      {/* ── 위치 공유 (학생 본인만 표시) ── */}
      {!isMaster && (
        <div className={`${card} px-4 py-3 flex items-center gap-3`}>
          <span className="text-base shrink-0">📍</span>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-extrabold text-stone-700">부모님께 내 위치 공유</p>
            <p className="text-[10px] text-stone-400 leading-snug mt-0.5">
              {shareLoc ? "위치를 공유하는 중이에요 (2분마다 갱신)" : "켜면 부모님이 내 위치를 지도로 볼 수 있어요"}
            </p>
          </div>
          <button
            onClick={toggleShareLoc}
            className={`w-12 h-7 rounded-full shrink-0 transition-all relative ${shareLoc ? theme.bg : "bg-stone-200"}`}
          >
            <span className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow transition-all ${shareLoc ? "left-[22px]" : "left-0.5"}`}></span>
          </button>
        </div>
      )}

      {/* ── 버전 / 최종 수정일 ── */}
      <p className="text-center text-[10px] font-medium text-stone-400 pt-1 pb-2 tabular-nums">
        우리집 공부방 {APP_VERSION} · 최종 수정 {LAST_UPDATED}
      </p>
    </div>
  );
}

// ═══════════ 한줄 채팅 ═══════════
function ChatBox({ theme, chat, sendChat, deleteChat, isMaster, currentUser }) {
  const [text, setText] = useState("");
  const [expanded, setExpanded] = useState(false);

  const messages = chat || [];
  const shown = expanded ? messages.slice(0, 30) : messages.slice(0, 4);

  const submit = () => {
    if (!text.trim()) return;
    if (sendChat(text)) setText("");
  };

  const relTime = (ms) => {
    const diff = Math.floor((Date.now() - ms) / 1000);
    if (diff < 60) return "방금";
    if (diff < 3600) return `${Math.floor(diff / 60)}분 전`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}시간 전`;
    return `${Math.floor(diff / 86400)}일 전`;
  };

  return (
    <div className={`${card} px-4 py-3`}>
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-1.5">
          <span className="text-xs">💬</span>
          <span className="text-[11px] font-extrabold text-stone-600">한줄 채팅</span>
          {messages.length > 0 && (
            <span className="text-[10px] font-bold text-stone-400">{messages.length}</span>
          )}
        </div>
        {messages.length > 4 && (
          <button
            onClick={() => setExpanded((v) => !v)}
            className="text-[10px] font-bold text-stone-400 px-1.5 py-0.5 rounded-md bg-stone-100 active:scale-95"
          >
            {expanded ? "접기" : "더보기"}
          </button>
        )}
      </div>

      {/* 메시지 목록 (최신순) */}
      {messages.length === 0 ? (
        <p className="text-[11px] text-stone-400 py-2 px-0.5">아직 대화가 없어요. 첫 한마디를 남겨보세요!</p>
      ) : (
        <div className={`space-y-1 ${expanded ? "max-h-64 overflow-y-auto" : ""}`}>
          {shown.map((m) => {
            const mine = m.name === currentUser?.name;
            const canDelete = isMaster || mine;
            return (
              <div
                key={m.id}
                className={`group flex items-start gap-1.5 px-2.5 py-1.5 rounded-xl ${mine ? theme.bgSoft : "bg-stone-50"}`}
              >
                <span className={`text-[11px] font-extrabold shrink-0 ${m.role === "master" ? "text-amber-500" : theme.textDeep}`}>
                  {m.name}
                </span>
                <span className="flex-1 min-w-0 text-[12px] font-medium text-stone-700 leading-snug break-words">
                  {m.text}
                </span>
                <span className="text-[9px] text-stone-400 shrink-0 mt-0.5 tabular-nums">{relTime(m.at)}</span>
                {canDelete && (
                  <button
                    onClick={() => deleteChat(m.id)}
                    aria-label="삭제"
                    className="text-[10px] text-stone-300 shrink-0 mt-0.5 active:text-red-500"
                  >
                    ✕
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 한 줄 입력 */}
      <div className="flex items-center gap-1.5 mt-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          placeholder="한마디 남기기…"
          maxLength={200}
          className={`flex-1 h-10 px-3 text-[13px] ${input}`}
        />
        <button
          onClick={submit}
          disabled={!text.trim()}
          className={`h-10 px-4 rounded-xl text-white text-xs font-extrabold shrink-0 active:scale-95 disabled:opacity-30 ${theme.bg}`}
        >
          전송
        </button>
      </div>
    </div>
  );
}

// ═══════════ 진동 알림 설정 (기기별) ═══════════
function VibrateToggle({ theme }) {
  const [on, setOn] = useState(vibrateOn);
  const supported = typeof navigator !== "undefined" && !!navigator.vibrate;

  const toggle = () => {
    const next = !on;
    setOn(next);
    try { localStorage.setItem(VIBRATE_KEY, next ? "1" : "0"); } catch (e) { /* 무시 */ }
    if (next) buzz([80, 50, 80]); // 켤 때 한 번 울려서 확인
  };

  return (
    <div className={`${card} px-4 py-3 flex items-center gap-3`}>
      <span className="text-base shrink-0">📳</span>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-extrabold text-stone-700">진동 알림</p>
        <p className="text-[10px] text-stone-400 leading-snug mt-0.5">
          {!supported
            ? "이 기기는 진동을 지원하지 않아요 (PC 등)"
            : on
              ? "타이머 종료·휴식 끝·포인트 획득 때 울려요"
              : "진동이 꺼져 있어요"}
        </p>
      </div>
      <button
        onClick={toggle}
        disabled={!supported}
        className={`w-12 h-7 rounded-full shrink-0 transition-all relative disabled:opacity-30 ${on && supported ? theme.bg : "bg-stone-200"}`}
      >
        <span className={`absolute top-0.5 w-6 h-6 rounded-full bg-white shadow transition-all ${on && supported ? "left-[22px]" : "left-0.5"}`}></span>
      </button>
    </div>
  );
}

// ═══════════ 공부로그 피드 ═══════════
function ActivityFeed({ theme, activityLog, open, setOpen }) {
  const logs = activityLog || [];
  const latest = logs[0];

  const KIND_DOT = {
    start: "bg-sky-400", stop: "bg-emerald-400", done: "bg-amber-400",
    approve: "bg-violet-400", buy: "bg-rose-400", cancel: "bg-orange-400", use: "bg-teal-400", bonus: "bg-fuchsia-400", refund: "bg-emerald-400",
  };

  // 날짜별 그룹핑 (펼친 상태에서만 사용)
  const groups = useMemo(() => {
    const g = [];
    logs.forEach((a) => {
      const key = new Date(a.at).toDateString();
      const last = g[g.length - 1];
      if (last && last.key === key) last.items.push(a);
      else g.push({ key, dateMs: a.at, items: [a] });
    });
    return g;
  }, [logs]);

  return (
    <div className={`${card} overflow-hidden`}>
      {/* 접힌 상태: 한 줄 */}
      <button
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center gap-2.5 px-4 py-3.5 active:bg-stone-50"
      >
        <span className="text-sm shrink-0">📓</span>
        <span className={label + " shrink-0"}>공부로그</span>
        <span className="flex-1 min-w-0 text-left text-xs font-medium text-stone-500 truncate">
          {latest ? latest.text : "아직 활동 기록이 없어요"}
        </span>
        <span className={`shrink-0 text-stone-300 transition-transform duration-200 ${open ? "rotate-90" : ""}`}>
          <ArrowRightIcon />
        </span>
      </button>

      {/* 펼친 상태: 최신순 전체 리스트 */}
      {open && (
        <div className="border-t border-stone-100 max-h-96 overflow-y-auto">
          {logs.length === 0 ? (
            <p className="text-xs text-stone-400 text-center py-8">아직 활동 기록이 없어요.</p>
          ) : (
            groups.map((g) => (
              <div key={g.key}>
                <p className="sticky top-0 bg-stone-50/95 backdrop-blur px-4 py-1.5 text-[11px] font-bold text-stone-400 border-b border-stone-100">
                  {fmtDate(g.dateMs)}
                </p>
                {g.items.map((a) => (
                  <div key={a.id} className="flex items-start gap-2.5 px-4 py-2.5 border-b border-stone-50">
                    <span className={`w-1.5 h-1.5 rounded-full mt-1.5 shrink-0 ${KIND_DOT[a.kind] || "bg-stone-300"}`}></span>
                    <p className="flex-1 min-w-0 text-[13px] font-medium text-stone-700 leading-snug">{a.text}</p>
                    <span className="text-[10px] text-stone-400 shrink-0 tabular-nums mt-0.5">{fmtTime(a.at)}</span>
                  </div>
                ))}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

// ═══════════ 할 일 탭 ═══════════
function TodoTab({ theme, profile, toggleStudent, toggleParent, addTodo, editTodo, deleteTodo, targetDate, setTargetDate, isMaster }) {
  const [text, setText] = useState("");
  const [startH, setStartH] = useState("");
  const [startM, setStartM] = useState("");
  const [dur, setDur] = useState(30);
  const [subject, setSubject] = useState("math");
  const [pts, setPts] = useState(10);

  const time =
    startH === "" ? "" : `${pad2(Math.min(23, parseInt(startH, 10) || 0))}:${pad2(Math.min(59, parseInt(startM || "0", 10) || 0))}`;
  const validDur = Math.max(5, Math.min(600, parseInt(dur, 10) || 0));

  const submit = () => {
    if (!text.trim()) return;
    if (time && (!dur || parseInt(dur, 10) <= 0)) return;
    const ok = addTodo(text.trim(), subject, pts, time, time ? validDur : null);
    if (ok) { setText(""); setStartH(""); setStartM(""); setDur(30); }
  };

  const td = new Date(targetDate);
  const isToday = isSameDay(targetDate, now());
  const targetLabel = `${td.getMonth() + 1}월 ${td.getDate()}일 (${["일","월","화","수","목","금","토"][td.getDay()]})`;
  const targetInputValue = `${td.getFullYear()}-${pad2(td.getMonth() + 1)}-${pad2(td.getDate())}`;

  // 날짜 이동 (달력이 안 열리는 기기에서도 확실히 바꿀 수 있게)
  const shiftDay = (delta) => {
    const d = new Date(targetDate);
    d.setDate(d.getDate() + delta);
    d.setHours(0, 0, 0, 0);
    setTargetDate(d.getTime());
  };

  // 선택한 날짜(targetDate)의 할 일을 보여줌 → 내일 이후 등록분도 여기서 수정/삭제 가능
  const dayTodos = profile.todos.filter((t) => isSameDay(t.createdAt, targetDate));
  const pending = dayTodos.filter((t) => !t.done && !t.studentDone).sort(byTime);
  const waiting = dayTodos.filter((t) => !t.done && t.studentDone).sort(byTime);
  const done = dayTodos.filter((t) => t.done);
  const dayLabelShort = isToday ? "오늘" : `${td.getMonth() + 1}.${td.getDate()}`;

  return (
    <div className="space-y-3.5">
      {/* 등록 날짜 + 추가 폼 통합 */}
      <div className={`${card} p-4 space-y-3.5`}>
        <SectionLabel accent={theme.bg}>할 일 추가</SectionLabel>

        {/* 날짜 선택: 달력 탭 + 좌우 화살표로 이동 */}
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => shiftDay(-1)}
            aria-label="이전 날"
            className="w-9 h-11 shrink-0 rounded-xl bg-stone-100 text-stone-500 text-sm font-extrabold active:scale-95"
          >
            ‹
          </button>

          <div className={`relative flex-1 h-11 rounded-xl ${theme.bgSoft} flex items-center justify-center gap-1.5 px-2`}>
            <span className="text-sm shrink-0">📅</span>
            <span className={`text-[13px] font-extrabold ${theme.textDeep} truncate`}>
              {targetLabel}{isToday ? " · 오늘" : ""}
            </span>
            <input
              type="date"
              value={targetInputValue}
              onChange={(e) => {
                if (!e.target.value) return;
                const [y, m, d] = e.target.value.split("-").map(Number);
                setTargetDate(new Date(y, m - 1, d).getTime());
              }}
              onClick={(e) => { if (e.currentTarget.showPicker) { try { e.currentTarget.showPicker(); } catch {} } }}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            />
          </div>

          <button
            onClick={() => shiftDay(1)}
            aria-label="다음 날"
            className="w-9 h-11 shrink-0 rounded-xl bg-stone-100 text-stone-500 text-sm font-extrabold active:scale-95"
          >
            ›
          </button>

          {!isToday && (
            <button
              onClick={() => setTargetDate(todayStartMs())}
              className={`h-11 px-3 shrink-0 rounded-xl ${theme.bg} text-white text-xs font-extrabold active:scale-95`}
            >
              오늘
            </button>
          )}
        </div>

        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          placeholder="할 일을 입력하세요"
          className={`w-full h-13 py-3 px-4 text-base ${input}`}
        />

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-stone-400 shrink-0 w-12">시작</span>
          <input type="number" min="0" max="23" inputMode="numeric" value={startH} onChange={(e) => setStartH(e.target.value.slice(0, 2))} placeholder="17" className={`w-14 h-11 text-center text-base font-bold ${input}`} />
          <span className="text-xs text-stone-400">시</span>
          <input type="number" min="0" max="59" inputMode="numeric" value={startM} onChange={(e) => setStartM(e.target.value.slice(0, 2))} placeholder="00" className={`w-14 h-11 text-center text-base font-bold ${input}`} />
          <span className="text-xs text-stone-400">분</span>
          {startH !== "" && (
            <button onClick={() => { setStartH(""); setStartM(""); }} className="ml-auto h-11 px-3 rounded-xl bg-stone-100 text-stone-500 text-xs font-bold active:scale-95">지우기</button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-stone-400 shrink-0 w-12">시간</span>
          {[20, 30, 50, 60].map((d) => (
            <button key={d} onClick={() => setDur(d)} className={`h-10 flex-1 rounded-xl text-sm font-bold transition-all active:scale-95 ${
              parseInt(dur, 10) === d ? `${theme.bg} text-white` : "bg-stone-100 text-stone-500"
            }`}>{d}분</button>
          ))}
          <input type="number" min="5" max="600" inputMode="numeric" value={dur} onChange={(e) => setDur(e.target.value)} className={`w-14 h-10 text-center text-sm font-bold ${input}`} />
        </div>

        {time && (
          <p className={`text-[11px] px-1 font-bold ${theme.text}`}>
            {td.getMonth() + 1}.{td.getDate()} {time} — {addMin(time, validDur)} · {validDur}분
          </p>
        )}

        <div className="flex flex-wrap gap-1.5">
          {SUBJECTS.map((s) => (
            <button key={s.id} onClick={() => setSubject(s.id)} className={`h-9 px-3.5 rounded-full text-xs font-bold transition-all active:scale-95 ${
              subject === s.id ? `${theme.bg} text-white` : `bg-stone-100 ${s.dot}`
            }`}>{s.label}</button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-stone-400 shrink-0 w-12">점수</span>
          {[5, 10, 20].map((p) => (
            <button key={p} onClick={() => setPts(p)} className={`h-10 flex-1 rounded-xl text-sm font-bold transition-all active:scale-95 ${
              pts === p ? `${theme.bg} text-white` : "bg-stone-100 text-stone-500"
            }`}>{p}P</button>
          ))}
        </div>

        <button
          onClick={submit}
          disabled={!text.trim()}
          className={`w-full h-13 py-3.5 rounded-2xl text-white text-sm font-extrabold transition-all active:scale-95 disabled:opacity-30 ${theme.bg}`}
        >
          + {td.getMonth() + 1}.{td.getDate()}에 추가하기
        </button>
      </div>

      {/* 안내: 체크 방식 */}
      <div className={`${theme.bgSoft} rounded-2xl px-4 py-3 flex items-center gap-3`}>
        <div className="flex gap-1.5 shrink-0">
          <span className={`w-8 h-8 rounded-lg ${theme.bg} text-white text-[10px] font-extrabold flex flex-col items-center justify-center leading-none`}>1차<span className="text-[8px] mt-0.5">학생</span></span>
          <span className="w-8 h-8 rounded-lg bg-stone-700 text-white text-[10px] font-extrabold flex flex-col items-center justify-center leading-none">2차<span className="text-[8px] mt-0.5">부모</span></span>
        </div>
        <p className="text-[11px] font-bold text-stone-500 leading-snug">
          학생이 1차 체크 → 부모가 2차 확인하면 포인트가 지급돼요
        </p>
      </div>

      <section className="space-y-2">
        <SectionLabel accent="bg-stone-400">{dayLabelShort} 진행 중 · {pending.length}</SectionLabel>
        {pending.length === 0 && <p className="text-stone-400 text-xs py-2">진행 중인 할 일이 없어요.</p>}
        {pending.map((t) => (
          <TodoItem key={t.id} todo={t} theme={theme} onStudent={toggleStudent} onParent={toggleParent} onEdit={editTodo} onDelete={deleteTodo} />
        ))}
      </section>

      {waiting.length > 0 && (
        <section className="space-y-2">
          <SectionLabel accent="bg-amber-400">{dayLabelShort} 부모 확인 대기 · {waiting.length}</SectionLabel>
          {waiting.map((t) => (
            <TodoItem key={t.id} todo={t} theme={theme} onStudent={toggleStudent} onParent={toggleParent} onEdit={editTodo} onDelete={deleteTodo} />
          ))}
        </section>
      )}

      {done.length > 0 && (
        <section className="space-y-2">
          <SectionLabel accent="bg-stone-300">{dayLabelShort} 완료 · {done.length}</SectionLabel>
          <div className="bg-stone-100/70 rounded-3xl p-2 space-y-2">
            {done.map((t) => (
              <TodoItem key={t.id} todo={t} theme={theme} onStudent={toggleStudent} onParent={toggleParent} onDelete={deleteTodo} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

// ── 2단계 체크 버튼 (1차 학생 / 2차 부모 표기) ──
function CheckBtn({ topLabel, subLabel, checked, onClick, accentClass }) {
  return (
    <button
      onClick={onClick}
      className={`w-11 h-14 shrink-0 rounded-xl border-2 flex flex-col items-center justify-center transition-all active:scale-90 leading-none ${
        checked ? `${accentClass} border-transparent text-white` : "border-stone-200 bg-white text-stone-300"
      }`}
    >
      {checked ? (
        <span className="text-lg font-bold">✓</span>
      ) : (
        <>
          <span className="text-[11px] font-extrabold">{topLabel}</span>
          <span className="text-[8px] font-bold mt-0.5">{subLabel}</span>
        </>
      )}
    </button>
  );
}

function TodoItem({ todo, theme, onStudent, onParent, onEdit, onDelete, compact }) {
  const [editing, setEditing] = useState(false);
  const [eText, setEText] = useState(todo.text);
  const [eH, setEH] = useState(todo.time ? todo.time.split(":")[0] : "");
  const [eM, setEM] = useState(todo.time ? todo.time.split(":")[1] : "");
  const [eDur, setEDur] = useState(todo.duration || 30);
  const subj = SUBJECTS.find((s) => s.id === todo.subject) || SUBJECTS[5];

  const eTime =
    eH === "" ? "" : `${pad2(Math.min(23, parseInt(eH, 10) || 0))}:${pad2(Math.min(59, parseInt(eM || "0", 10) || 0))}`;

  const resetEdit = () => {
    setEText(todo.text);
    setEH(todo.time ? todo.time.split(":")[0] : "");
    setEM(todo.time ? todo.time.split(":")[1] : "");
    setEDur(todo.duration || 30);
  };

  const saveEdit = () => {
    if (!eText.trim()) return;
    const d = Math.max(5, Math.min(600, parseInt(eDur, 10) || 0));
    const ok = onEdit(todo.id, eText.trim(), eTime, eTime ? d : null);
    if (ok) setEditing(false);
  };

  if (editing) {
    return (
      <div className="bg-white rounded-2xl border-2 border-stone-300 p-3 space-y-2">
        <input value={eText} onChange={(e) => setEText(e.target.value)} className={`w-full h-12 px-3 text-base ${input}`} />
        <div className="flex items-center gap-2 flex-wrap">
          <input type="number" min="0" max="23" inputMode="numeric" value={eH} onChange={(e) => setEH(e.target.value.slice(0, 2))} placeholder="17" className={`w-14 h-11 text-center text-base font-bold ${input}`} />
          <span className="text-sm text-stone-500">시</span>
          <input type="number" min="0" max="59" inputMode="numeric" value={eM} onChange={(e) => setEM(e.target.value.slice(0, 2))} placeholder="00" className={`w-14 h-11 text-center text-base font-bold ${input}`} />
          <span className="text-sm text-stone-500">분</span>
          <input type="number" min="5" max="600" inputMode="numeric" value={eDur} onChange={(e) => setEDur(e.target.value)} className={`w-16 h-11 text-center text-base font-bold ${input}`} />
          <span className="text-sm text-stone-500">분</span>
        </div>
        <div className="flex gap-2">
          <button onClick={saveEdit} className={`flex-1 h-11 rounded-xl text-white text-sm font-extrabold active:scale-95 ${theme.bg}`}>저장</button>
          <button onClick={() => { setEditing(false); resetEdit(); }} className="flex-1 h-11 rounded-xl bg-stone-100 text-stone-500 text-sm font-bold active:scale-95">취소</button>
        </div>
      </div>
    );
  }

  const waiting = todo.studentDone && !todo.done;

  return (
    <div className={`rounded-2xl flex items-center gap-2.5 p-2.5 bg-white ${
      todo.done ? "border border-stone-100" : waiting ? "border-2 border-amber-300" : "border border-stone-100"
    }`}>
      <div className="flex gap-1.5 shrink-0">
        <CheckBtn topLabel="1차" subLabel="학생" checked={todo.studentDone} onClick={() => onStudent(todo.id)} accentClass={theme.bg} />
        <CheckBtn topLabel="2차" subLabel="부모" checked={todo.done} onClick={() => onParent(todo.id)} accentClass="bg-stone-700" />
      </div>
      <div className="flex-1 min-w-0">
        <p className={`text-[15px] font-bold leading-snug ${todo.done ? "line-through text-stone-400" : "text-stone-800"}`}>
          {todo.text}
        </p>
        <div className="flex items-center gap-1.5 mt-1 flex-wrap">
          {todo.time && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-stone-100 text-stone-500 tabular-nums">
              {todo.time}{todo.duration ? `-${addMin(todo.time, todo.duration)}` : ""}
            </span>
          )}
          <span className={`text-[10px] font-bold ${subj.dot}`}>{subj.label}</span>
          <span className={`text-[10px] font-extrabold ${theme.text}`}>+{todo.pts}P</span>
          {waiting && <span className="text-[10px] font-extrabold text-amber-500">확인대기</span>}
        </div>
      </div>
      {!compact && onEdit && !todo.done && (
        <button onClick={() => setEditing(true)} className="w-8 h-10 shrink-0 rounded-lg text-stone-300 text-sm active:scale-90 active:text-stone-600">✎</button>
      )}
      {!compact && onDelete && (
        <button onClick={() => onDelete(todo.id)} className="w-8 h-10 shrink-0 rounded-lg text-stone-300 text-sm active:scale-90 active:text-red-500">✕</button>
      )}
    </div>
  );
}

// ═══════════ 상점 탭 ═══════════
function ShopTab({ theme, profile, buyReward, addReward, deleteReward, editReward, isMaster, useOwnedReward, undoUsedReward, refundOwnedReward }) {
  const [view, setView] = useState("shop");
  if (view === "history") return <PurchaseHistory theme={theme} profile={profile} onBack={() => setView("shop")} isMaster={isMaster} useOwnedReward={useOwnedReward} undoUsedReward={undoUsedReward} refundOwnedReward={refundOwnedReward} />;
  return <ShopMain theme={theme} profile={profile} buyReward={buyReward} addReward={addReward} deleteReward={deleteReward} editReward={editReward} isMaster={isMaster} onHistory={() => setView("history")} />;
}

function ShopMain({ theme, profile, buyReward, addReward, deleteReward, editReward, isMaster, onHistory }) {
  const [name, setName] = useState("");
  const [cost, setCost] = useState("");
  const [adding, setAdding] = useState(false);
  const [confirmId, setConfirmId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [eName, setEName] = useState("");
  const [eCost, setECost] = useState("");

  const submit = () => {
    const c = parseInt(cost, 10);
    if (!name.trim() || !c || c <= 0) return;
    if (addReward(name.trim(), c)) { setName(""); setCost(""); setAdding(false); }
  };
  const startEdit = (r) => { setEditingId(r.id); setEName(r.name); setECost(String(r.cost)); };
  const saveEdit = () => {
    const c = parseInt(eCost, 10);
    if (!eName.trim() || !c || c <= 0) return;
    if (editReward(editingId, eName.trim(), c)) { setEditingId(null); setEName(""); setECost(""); }
  };

  return (
    <div className="space-y-3.5">
      {/* 컴팩트 잔액 바 */}
      <div className={`${card} p-4 flex items-center justify-between`}>
        <div className="flex items-center gap-3">
          <div className={`w-11 h-11 rounded-2xl ${theme.bg} flex items-center justify-center text-white text-lg shrink-0`}>🎁</div>
          <div>
            <p className={label}>보유 포인트</p>
            <p className="text-2xl font-extrabold tabular-nums leading-tight">
              {profile.points}<span className={`text-sm ml-0.5 ${theme.text}`}>P</span>
            </p>
          </div>
        </div>
        <button onClick={onHistory} className="flex items-center gap-1 h-9 px-3.5 rounded-full bg-stone-100 text-stone-600 text-xs font-bold active:scale-95">
          교환 내역 <ArrowRightIcon />
        </button>
      </div>

      {/* 보상 목록 */}
      <section className="space-y-2">
        <SectionLabel accent={theme.bg}>보상 목록 · {profile.rewards.length}</SectionLabel>
        {profile.rewards.map((r) => {
          const affordable = profile.points >= r.cost;
          const confirming = confirmId === r.id;
          const isEditing = editingId === r.id;

          if (isEditing) {
            return (
              <div key={r.id} className="bg-white rounded-2xl border-2 border-stone-300 p-3 space-y-2">
                <input value={eName} onChange={(e) => setEName(e.target.value)} className={`w-full h-11 px-3 text-base ${input}`} placeholder="보상 이름" />
                <div className="flex items-center gap-2">
                  <input value={eCost} onChange={(e) => setECost(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" className={`flex-1 h-11 px-3 text-center text-base font-bold ${input}`} placeholder="포인트" />
                  <button onClick={saveEdit} className={`h-11 px-4 rounded-xl text-white text-sm font-extrabold active:scale-95 ${theme.bg}`}>저장</button>
                  <button onClick={() => { setEditingId(null); }} className="h-11 px-3 rounded-xl bg-stone-100 text-stone-500 text-sm font-bold active:scale-95">취소</button>
                </div>
              </div>
            );
          }

          return (
            <div key={r.id} className={`${card} p-3.5 flex items-center gap-3`}>
              <div className="flex-1 min-w-0">
                <p className="text-[15px] font-bold text-stone-800">{r.name}</p>
                <p className={`text-base font-extrabold mt-0.5 ${theme.text} tabular-nums`}>{r.cost}P</p>
              </div>
              {confirming ? (
                <div className="flex gap-2">
                  <button onClick={() => { buyReward(r); setConfirmId(null); }} className={`h-11 px-4 rounded-xl text-white text-sm font-extrabold active:scale-95 ${theme.bg}`}>확인</button>
                  <button onClick={() => setConfirmId(null)} className="h-11 px-3 rounded-xl bg-stone-100 text-stone-500 text-sm font-bold active:scale-95">취소</button>
                </div>
              ) : (
                <>
                  <button
                    onClick={() => { if (affordable) setConfirmId(r.id); else buyReward(r); }}
                    className={`h-11 px-5 rounded-xl text-sm font-extrabold transition-all active:scale-95 ${
                      affordable ? `${theme.bg} text-white` : "bg-stone-100 text-stone-400"
                    }`}
                  >교환</button>
                  {isMaster && (
                    <>
                      <button onClick={() => startEdit(r)} className="w-8 h-11 text-stone-400 active:text-stone-700 text-sm">✎</button>
                      <button onClick={() => deleteReward(r.id)} className="w-8 h-11 text-stone-400 active:text-red-500 text-sm">✕</button>
                    </>
                  )}
                </>
              )}
            </div>
          );
        })}
      </section>

      {isMaster ? (
        adding ? (
          <div className={`${card} p-4 space-y-3`}>
            <SectionLabel accent="bg-amber-400">새 보상 (부모)</SectionLabel>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="보상 이름 (예: 치킨 파티)" className={`w-full h-12 px-4 text-base ${input}`} />
            <input value={cost} onChange={(e) => setCost(e.target.value.replace(/[^0-9]/g, ""))} placeholder="필요 포인트 (예: 150)" inputMode="numeric" className={`w-full h-12 px-4 text-base ${input}`} />
            <div className="flex gap-2">
              <button onClick={submit} className={`flex-1 h-12 rounded-2xl text-white font-extrabold active:scale-95 ${theme.bg}`}>추가</button>
              <button onClick={() => setAdding(false)} className="flex-1 h-12 rounded-2xl bg-stone-100 text-stone-500 font-bold active:scale-95">취소</button>
            </div>
          </div>
        ) : (
          <button onClick={() => setAdding(true)} className="w-full h-12 rounded-2xl border border-dashed border-stone-300 text-stone-500 font-bold active:scale-95 bg-white text-sm">
            + 새 보상 추가 (부모)
          </button>
        )
      ) : (
        <p className="text-[11px] text-stone-400 text-center py-1">보상 추가·수정은 부모(관리자)만 가능해요</p>
      )}
    </div>
  );
}

// ═══════════ 교환 내역 ═══════════
function PurchaseHistory({ theme, profile, onBack, isMaster, useOwnedReward, undoUsedReward, refundOwnedReward }) {
  const [confirmRefund, setConfirmRefund] = useState(null);
  const purchases = profile.purchases || [];
  const usedRewards = profile.usedRewards || {};
  const total = purchases.reduce((s, p) => s + p.cost, 0);

  // 보유 교환권: 이름별로 (구매 개수 − 사용 개수) 집계
  const inventory = useMemo(() => {
    const map = {};
    purchases.forEach((p) => {
      if (!map[p.name]) map[p.name] = { name: p.name, bought: 0, lastAt: p.at, cost: p.cost };
      map[p.name].bought += 1;
      if (p.at > map[p.name].lastAt) map[p.name].lastAt = p.at;
    });
    return Object.values(map)
      .map((it) => {
        const used = usedRewards[it.name] || 0;
        return { ...it, used, remaining: Math.max(0, it.bought - used) };
      })
      .sort((a, b) => b.lastAt - a.lastAt);
  }, [purchases, usedRewards]);

  const ownedList = inventory.filter((it) => it.remaining > 0);

  const groups = useMemo(() => {
    const g = [];
    purchases.forEach((p) => {
      const d = new Date(p.at);
      const key = `${d.getFullYear()}-${d.getMonth()}`;
      const label = `${d.getFullYear()}년 ${d.getMonth() + 1}월`;
      const last = g[g.length - 1];
      if (last && last.key === key) last.items.push(p);
      else g.push({ key, label, items: [p] });
    });
    return g;
  }, [purchases]);

  return (
    <div className="space-y-3.5">
      <button onClick={onBack} className="flex items-center gap-2 text-xs font-bold text-stone-500 active:text-stone-900 active:scale-95 py-1">
        <ArrowLeftIcon /> 상점으로
      </button>

      <div className={`${card} p-4 flex items-center justify-between`}>
        <div>
          <p className={label}>교환 내역</p>
          <p className="text-sm font-bold text-stone-700 mt-1">총 {purchases.length}건 교환</p>
        </div>
        <div className="text-right">
          <p className={label}>사용 포인트</p>
          <p className={`text-2xl font-extrabold ${theme.text} tabular-nums leading-tight`}>{total}P</p>
        </div>
      </div>

      {/* ── 보유 교환권 ── */}
      <section className="space-y-2">
        <SectionLabel accent={theme.bg} right={<span className={`text-[11px] font-bold ${theme.text} tabular-nums`}>{ownedList.reduce((s, it) => s + it.remaining, 0)}개 보유</span>}>
          보유 교환권
        </SectionLabel>
        {ownedList.length === 0 ? (
          <div className={`${card} p-6 text-center`}>
            <p className="text-sm text-stone-400">사용 가능한 교환권이 없어요</p>
          </div>
        ) : (
          <div className="space-y-2">
            {ownedList.map((it) => (
              <div key={it.name} className={`${card} p-3.5`}>
                <div className="flex items-center gap-3">
                  <div className={`w-10 h-10 rounded-xl ${theme.bgSoft} ${theme.text} flex items-center justify-center text-base shrink-0`}>🎫</div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[15px] font-extrabold text-stone-800 truncate">
                      {it.name} <span className={theme.text}>× {it.remaining}개</span>
                    </p>
                    <p className="text-[11px] text-stone-400 mt-0.5 tabular-nums">
                      누적 {it.bought}개 교환{it.used > 0 ? ` · ${it.used}개 사용` : ""} · 개당 {it.cost}P
                    </p>
                  </div>
                  {!isMaster && (
                    <span className={`shrink-0 text-lg font-extrabold ${theme.text} tabular-nums`}>{it.remaining}</span>
                  )}
                </div>

                {confirmRefund === it.name ? (
                  <div className="mt-2.5 pt-2.5 border-t border-stone-100 space-y-2">
                    <p className="text-[11px] font-bold text-stone-600">
                      "{it.name}" 1개를 취소하고 <span className="text-emerald-600">+{it.cost}P</span> 돌려받을까요?
                    </p>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setConfirmRefund(null)}
                        className="flex-1 h-10 rounded-xl bg-stone-100 text-stone-600 text-xs font-extrabold active:scale-95"
                      >
                        취소
                      </button>
                      <button
                        onClick={() => { refundOwnedReward(it.name); setConfirmRefund(null); }}
                        className="flex-1 h-10 rounded-xl bg-emerald-500 text-white text-xs font-extrabold active:scale-95"
                      >
                        네, 환불할게요
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-2.5 pt-2.5 border-t border-stone-100 flex gap-2">
                    {isMaster && (
                      <button
                        onClick={() => useOwnedReward(it.name)}
                        className={`flex-1 h-10 rounded-xl ${theme.bg} text-white text-xs font-extrabold active:scale-95`}
                      >
                        1개 사용
                      </button>
                    )}
                    <button
                      onClick={() => setConfirmRefund(it.name)}
                      className="flex-1 h-10 rounded-xl border-2 border-emerald-200 text-emerald-600 text-xs font-extrabold active:scale-95"
                    >
                      환불 (+{it.cost}P)
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        <p className="text-[10px] text-stone-400 px-1 leading-relaxed">
          {isMaster
            ? '"1개 사용"을 누르면 보유 개수가 줄어요. 아직 안 쓴 교환권은 "환불"로 포인트를 돌려받을 수 있어요.'
            : "아직 사용하지 않은 교환권은 환불해서 포인트를 돌려받을 수 있어요."}
        </p>
      </section>

      {/* ── 사용한 교환권 (관리자만, 되돌리기 가능) ── */}
      {isMaster && inventory.some((it) => it.used > 0) && (
        <section className="space-y-2">
          <SectionLabel accent="bg-stone-400">사용한 교환권</SectionLabel>
          <div className={`${card} divide-y divide-stone-100`}>
            {inventory.filter((it) => it.used > 0).map((it) => (
              <div key={it.name} className="flex items-center justify-between px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-bold text-stone-700 truncate">{it.name}</p>
                  <p className="text-[11px] text-stone-400 mt-0.5 tabular-nums">{it.used}개 사용 · {it.remaining}개 남음</p>
                </div>
                <button
                  onClick={() => undoUsedReward(it.name)}
                  className="h-9 px-3 rounded-xl bg-stone-100 text-stone-600 text-xs font-bold active:scale-95 shrink-0"
                >
                  1개 되돌리기
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── 교환 기록 (월별) ── */}
      {purchases.length === 0 ? (
        <div className={`${card} p-10 text-center`}>
          <p className="text-3xl mb-2 opacity-20">🎁</p>
          <p className="text-sm font-bold text-stone-500">아직 교환 내역이 없어요</p>
        </div>
      ) : (
        groups.map((g) => (
          <section key={g.key} className="space-y-2">
            <SectionLabel accent={theme.bg} right={<span className={`text-[11px] font-bold ${theme.text} tabular-nums`}>{g.items.length}건 · {g.items.reduce((s, p) => s + p.cost, 0)}P</span>}>
              {g.label}
            </SectionLabel>
            <div className={`${card} divide-y divide-stone-100`}>
              {g.items.map((p) => (
                <div key={p.id} className="flex items-center justify-between px-4 py-3">
                  <div>
                    <p className="text-sm font-bold text-stone-800">{p.name}</p>
                    <p className="text-[11px] text-stone-400 mt-0.5 tabular-nums">
                      {new Date(p.at).toLocaleDateString("ko-KR", { month: "long", day: "numeric", weekday: "short" })} {fmtTime(p.at)}
                    </p>
                  </div>
                  <p className="text-base font-extrabold text-stone-600 tabular-nums">-{p.cost}P</p>
                </div>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}

// ═══════════ 통계 탭 ═══════════
function DashTab({ theme, profile }) {
  const [range, setRange] = useState("week");
  const todayStr = localDateStr();
  const [customStart, setCustomStart] = useState(todayStr);
  const [customEnd, setCustomEnd] = useState(todayStr);

  const { start, end, label: rangeLabel } = useMemo(() => {
    if (range === "week") return { start: startOfWeek(), end: now() + 1, label: "이번 주" };
    if (range === "month") return { start: startOfMonth(), end: now() + 1, label: "이번 달" };
    const s = new Date(customStart + "T00:00:00").getTime();
    const e = new Date(customEnd + "T00:00:00").getTime() + 86400000;
    return { start: s, end: e, label: "지정 기간" };
  }, [range, customStart, customEnd]);

  const stats = useMemo(() => computeStats(profile, start, end), [profile, start, end]);
  const timerStats = useMemo(() => computeTimerStats(profile, start, end), [profile, start, end]);

  const barData = useMemo(() => {
    if (range === "week") {
      const ws = startOfWeek();
      return DAY_LABELS.map((label, i) => {
        const ds = ws + i * 86400000;
        return {
          label,
          done: profile.todos.filter((t) => t.done && t.doneAt >= ds && t.doneAt < ds + 86400000).length,
          minutes: (profile.timerLogs || []).filter((l) => l.at >= ds && l.at < ds + 86400000).reduce((sum, l) => sum + l.minutes, 0),
        };
      });
    }
    if (range === "month") {
      const ms = startOfMonth();
      const weeks = Math.ceil(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate() / 7);
      return Array.from({ length: weeks }, (_, i) => {
        const ds = ms + i * 7 * 86400000;
        return {
          label: `${i + 1}주`,
          done: profile.todos.filter((t) => t.done && t.doneAt >= ds && t.doneAt < ds + 7 * 86400000).length,
          minutes: (profile.timerLogs || []).filter((l) => l.at >= ds && l.at < ds + 7 * 86400000).reduce((sum, l) => sum + l.minutes, 0),
        };
      });
    }
    return null;
  }, [range, profile]);

  const R = 50;
  const CIRC = 2 * Math.PI * R;
  const invalidRange = range === "custom" && start >= end;

  return (
    <div className="space-y-3.5">
      <div className={`${card} p-1.5 flex gap-1`}>
        {[{ id: "week", label: "주간" }, { id: "month", label: "월간" }, { id: "custom", label: "기간" }].map((r) => (
          <button key={r.id} onClick={() => setRange(r.id)} className={`flex-1 h-10 rounded-full text-xs font-bold transition-all active:scale-95 ${
            range === r.id ? `${theme.bg} text-white` : "text-stone-500"
          }`}>{r.label}</button>
        ))}
      </div>

      {range === "custom" && (
        <div className={`${card} p-3 space-y-2`}>
          <div className="flex items-center gap-2">
            <input type="date" value={customStart} max={customEnd} onChange={(e) => setCustomStart(e.target.value)} className={`flex-1 h-11 px-3 text-sm ${input}`} />
            <span className="text-stone-400 font-bold">-</span>
            <input type="date" value={customEnd} min={customStart} onChange={(e) => setCustomEnd(e.target.value)} className={`flex-1 h-11 px-3 text-sm ${input}`} />
          </div>
          {invalidRange && <p className="text-xs text-red-500 px-1">종료일이 시작일보다 빠를 수 없어요.</p>}
        </div>
      )}

      {/* 공부시간 + 달성률 요약 (2열) */}
      <div className="grid grid-cols-2 gap-3">
        <div className={`${card} p-4`}>
          <p className={label}>총 공부시간</p>
          <p className={`text-2xl font-extrabold ${theme.text} tabular-nums mt-1 leading-tight`}>{fmtDur(timerStats.total)}</p>
          <p className="text-[11px] text-stone-400 mt-1 font-bold">타이머 {timerStats.count}회</p>
        </div>
        <div className={`${card} p-4 flex items-center gap-3`}>
          <div className="relative w-16 h-16 shrink-0">
            <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90">
              <circle cx="60" cy="60" r={R} fill="none" stroke="#f5f5f4" strokeWidth="10" />
              <circle cx="60" cy="60" r={R} fill="none" stroke={theme.ring} strokeWidth="10" strokeLinecap="round" strokeDasharray={CIRC} strokeDashoffset={CIRC * (1 - stats.rate / 100)} style={{ transition: "stroke-dashoffset 0.6s ease" }} />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="text-base font-extrabold tabular-nums">{stats.rate}%</span>
            </div>
          </div>
          <div>
            <p className={label}>달성률</p>
            <p className="text-sm font-bold text-stone-600 mt-1 tabular-nums">{stats.done}/{stats.total}건</p>
            <p className={`text-[11px] font-extrabold ${theme.text} tabular-nums`}>{stats.pts}P 획득</p>
          </div>
        </div>
      </div>

      {/* 과목별 공부시간 */}
      {timerStats.bySubject.length > 0 && (
        <div className={`${card} p-4 space-y-2`}>
          <SectionLabel accent={theme.bg}>과목별 공부시간</SectionLabel>
          <div className="space-y-1.5 pt-1">
            {timerStats.bySubject.map((s) => (
              <div key={s.id} className="flex items-center justify-between text-sm">
                <span className={`font-bold ${s.dot}`}>● {s.label}</span>
                <span className="font-extrabold text-stone-600 tabular-nums">{fmtDur(s.minutes)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {barData && (
        <div className={`${card} p-4`}>
          <div className="flex items-center justify-between mb-3">
            <SectionLabel accent={theme.bg}>{range === "week" ? "요일별" : "주차별"}</SectionLabel>
            <div className="flex items-center gap-2.5 text-[10px] font-bold">
              <span className={`inline-flex items-center gap-1 ${theme.text}`}><span className={`w-2 h-2 rounded-sm ${theme.bg}`}></span>승인</span>
              <span className="inline-flex items-center gap-1 text-amber-500"><span className="w-2 h-2 rounded-sm bg-amber-400"></span>공부</span>
            </div>
          </div>
          <div className="flex items-end justify-between gap-1.5 h-28">
            {barData.map((d, i) => {
              const maxDone = Math.max(...barData.map((x) => x.done), 1);
              const maxMin = Math.max(...barData.map((x) => x.minutes), 1);
              return (
                <div key={i} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                  <div className="flex gap-0.5 items-end w-full h-full justify-center">
                    <div className={`w-1/3 rounded-t ${d.done > 0 ? theme.bg : "bg-stone-100"} transition-all duration-500`} style={{ height: `${Math.max((d.done / maxDone) * 80, 4)}%` }} />
                    <div className={`w-1/3 rounded-t ${d.minutes > 0 ? "bg-amber-400" : "bg-stone-100"} transition-all duration-500`} style={{ height: `${Math.max((d.minutes / maxMin) * 80, 4)}%` }} />
                  </div>
                  <span className="text-[10px] text-stone-400 font-bold">{d.label}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className={`${card} p-4 space-y-3`}>
        <SectionLabel accent={theme.bg}>과목별 달성률</SectionLabel>
        {stats.bySubject.length === 0 && <p className="text-sm text-stone-400">{rangeLabel}에 등록된 할 일이 없어요.</p>}
        {stats.bySubject.map((s) => (
          <div key={s.id}>
            <div className="flex items-center justify-between mb-1">
              <span className={`text-xs font-bold ${s.dot}`}>● {s.label}</span>
              <span className="text-xs font-bold text-stone-500 tabular-nums">{s.done}/{s.total} · {s.pct}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-stone-100 overflow-hidden">
              <div className={`h-full rounded-full ${theme.bg} transition-all duration-500`} style={{ width: `${s.pct}%` }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ═══════════ 위치 보기 (마스터 전용) ═══════════
function LocationView({ locations }) {
  const [selected, setSelected] = useState(null);
  const entries = Object.entries(THEMES)
    .map(([key, t]) => ({ key, theme: t, loc: locations[key] }))
    .filter((e) => e.loc);

  const relTime = (ms) => {
    const diff = Math.floor((Date.now() - ms) / 1000);
    if (diff < 60) return "방금 전";
    if (diff < 3600) return `${Math.floor(diff / 60)}분 전`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}시간 전`;
    return `${Math.floor(diff / 86400)}일 전`;
  };

  const active = selected
    ? entries.find((e) => e.key === selected) || entries[0]
    : entries[0];

  // 마커가 있는 OpenStreetMap 임베드 URL (키 불필요)
  const embedUrl = (loc) => {
    const d = 0.008;
    const bbox = `${loc.lng - d},${loc.lat - d},${loc.lng + d},${loc.lat + d}`;
    return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${loc.lat},${loc.lng}`;
  };
  const kakaoUrl = (loc) => `https://map.kakao.com/link/map/${encodeURIComponent(active.theme.realName)},${loc.lat},${loc.lng}`;

  if (entries.length === 0) {
    return (
      <div className={`${card} p-10 text-center space-y-3`}>
        <p className="text-3xl opacity-30">📍</p>
        <p className="text-sm font-bold text-stone-500">공유된 위치가 없어요</p>
        <p className="text-xs text-stone-400 leading-relaxed">
          아이가 자기 홈 화면에서 "부모님께 내 위치 공유"를<br />켜면 여기에 지도로 표시돼요.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* 아이 선택 칩 */}
      <div className={`${card} p-1.5 flex gap-1`}>
        {entries.map((e) => {
          const on = active.key === e.key;
          return (
            <button key={e.key} onClick={() => setSelected(e.key)} className={`flex-1 h-10 rounded-full text-xs font-bold transition-all active:scale-95 ${
              on ? `${e.theme.bg} text-white` : "text-stone-500"
            }`}>{e.theme.realName}</button>
          );
        })}
      </div>

      {/* 지도 */}
      <div className={`${card} overflow-hidden`}>
        <div className="w-full h-64 bg-stone-100">
          <iframe
            key={active.key}
            title="지도"
            className="w-full h-full border-0"
            src={embedUrl(active.loc)}
            loading="lazy"
          />
        </div>
        <div className="p-4 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className={`w-2.5 h-2.5 rounded-full ${active.theme.bg}`}></span>
              <p className="text-base font-extrabold text-stone-800">{active.theme.realName}</p>
            </div>
            <span className="text-[11px] font-bold text-stone-400">{relTime(active.loc.at)} 갱신</span>
          </div>
          <p className="text-xs text-stone-500 tabular-nums">
            좌표 {active.loc.lat.toFixed(5)}, {active.loc.lng.toFixed(5)}
            {active.loc.acc ? ` · 오차 약 ${active.loc.acc}m` : ""}
          </p>
          <p className="text-[11px] text-stone-400">
            마지막 확인: {fmtDate(active.loc.at)} {fmtTime(active.loc.at)}
          </p>
          <a
            href={kakaoUrl(active.loc)}
            target="_blank"
            rel="noopener noreferrer"
            className="block w-full h-11 rounded-2xl bg-stone-800 text-white text-sm font-extrabold flex items-center justify-center active:scale-95 mt-1"
          >
            큰 지도(카카오맵)로 열기
          </a>
        </div>
      </div>

      {/* 전체 목록 */}
      <section className="space-y-2">
        <SectionLabel accent="bg-stone-400">공유 중 · {entries.length}명</SectionLabel>
        {entries.map((e) => (
          <button key={e.key} onClick={() => setSelected(e.key)} className={`${card} w-full p-3.5 flex items-center gap-3 active:scale-[0.99] transition-transform`}>
            <div className={`w-9 h-9 rounded-xl ${e.theme.bg} flex items-center justify-center text-white text-sm font-extrabold shrink-0`}>
              {e.theme.realName[0]}
            </div>
            <div className="flex-1 min-w-0 text-left">
              <p className="text-sm font-bold text-stone-800">{e.theme.realName}</p>
              <p className="text-[11px] text-stone-400 tabular-nums">{relTime(e.loc.at)} · 오차 약 {e.loc.acc}m</p>
            </div>
            <span className="text-stone-300 shrink-0"><ArrowRightIcon /></span>
          </button>
        ))}
      </section>

      <p className="text-[10px] text-stone-400 text-center leading-relaxed px-3 pt-1">
        위치는 아이가 직접 공유를 켠 경우에만, 그 기기의 GPS로 표시돼요.<br />
        앱이 열려 있을 때 2분마다 갱신되며, 정확도는 기기·환경에 따라 달라질 수 있어요.
      </p>
    </div>
  );
}

// ═══════════ 관리자: 특별 포인트 부여 ═══════════
function AdminBonus({ data, awardBonusToKid, deductPointsFromKid, resetPointsForKid }) {
  const [kidKey, setKidKey] = useState("first");
  const [customPts, setCustomPts] = useState("20");
  const [customReason, setCustomReason] = useState("");
  const [mode, setMode] = useState("give"); // give=지급, take=회수
  const [confirmReset, setConfirmReset] = useState(false);
  const th = THEMES[kidKey];
  const isTake = mode === "take";

  const submitPreset = (item) => {
    awardBonusToKid(kidKey, { itemId: item.id, label: item.label, pts: BONUS_PTS });
  };
  const submitCustom = () => {
    const pts = parseInt(customPts, 10);
    if (!customReason.trim() || !pts) return;
    const ok = isTake
      ? deductPointsFromKid(kidKey, { reason: customReason.trim(), pts })
      : awardBonusToKid(kidKey, { itemId: null, label: customReason.trim(), pts });
    if (ok) setCustomReason("");
  };
  const doReset = () => {
    if (resetPointsForKid(kidKey)) setConfirmReset(false);
  };

  // 최근 포인트 조정 이력 (선택 학생)
  const recent = (data.history || [])
    .filter((h) => h.kidKey === kidKey && ["특별포인트", "특별포인트 취소", "특별포인트 회수", "포인트 회수", "포인트 초기화"].includes(h.action))
    .slice(0, 8);

  const today = todayStartMs();
  const todayCount = (data[kidKey]?.bonuses || []).filter((b) => isSameDay(b.at, today)).length;

  return (
    <div className="space-y-3.5">
      {/* 학생 선택 */}
      <div className={`${card} p-4 space-y-3`}>
        <SectionLabel accent={th.bg}>학생 선택</SectionLabel>
        <div className="flex gap-2">
          {Object.entries(THEMES).map(([key, t]) => {
            const on = kidKey === key;
            return (
              <button
                key={key}
                onClick={() => setKidKey(key)}
                className={`flex-1 h-14 rounded-2xl flex flex-col items-center justify-center transition-all active:scale-95 ${
                  on ? `${t.bg} text-white shadow-sm` : "bg-stone-50 border border-stone-100 text-stone-400"
                }`}
              >
                <span className={`text-[10px] font-bold ${on ? "text-white/80" : "text-stone-400"}`}>{t.name}·{t.grade}</span>
                <span className="text-sm font-extrabold leading-tight mt-0.5">{t.realName}</span>
              </button>
            );
          })}
        </div>
        <div className={`flex items-center justify-between px-1`}>
          <span className="text-[11px] font-bold text-stone-500">현재 보유</span>
          <span className={`text-base font-extrabold ${th.text} tabular-nums`}>{data[kidKey]?.points || 0}P</span>
        </div>
        <p className="text-[10px] text-stone-400 px-1">오늘 특별포인트 {todayCount}건 지급됨</p>
      </div>

      {/* 지급/회수 모드 전환 */}
      <div className={`${card} p-1.5 flex gap-1`}>
        <button onClick={() => setMode("give")} className={`flex-1 h-10 rounded-full text-xs font-bold transition-all active:scale-95 ${
          mode === "give" ? `${th.bg} text-white` : "text-stone-500"
        }`}>포인트 지급</button>
        <button onClick={() => setMode("take")} className={`flex-1 h-10 rounded-full text-xs font-bold transition-all active:scale-95 ${
          mode === "take" ? "bg-orange-500 text-white" : "text-stone-500"
        }`}>포인트 회수</button>
      </div>

      {/* 항목 선택 (프리셋 +20P) — 지급 모드에서만 */}
      {!isTake && (
        <div className={`${card} p-4 space-y-2`}>
          <SectionLabel accent={th.bg}>항목 선택 · 각 +{BONUS_PTS}P</SectionLabel>
          <div className="space-y-1.5 pt-1">
            {BONUS_ITEMS.map((item) => (
              <button
                key={item.id}
                onClick={() => submitPreset(item)}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-stone-50 active:scale-[0.99] transition-all"
              >
                <span className="text-[15px] shrink-0">{item.icon}</span>
                <span className="flex-1 text-left text-[13px] font-bold text-stone-600 truncate">{item.label}</span>
                <span className={`text-xs font-extrabold px-2.5 py-1 rounded-lg ${th.bg} text-white shrink-0`}>+{BONUS_PTS}P</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 직접 입력 (지급/회수 공용) */}
      <div className={`${card} p-4 space-y-2.5`}>
        <SectionLabel accent={isTake ? "bg-orange-500" : th.bg}>
          {isTake ? "직접 회수" : "직접 입력"}
        </SectionLabel>
        <input
          value={customReason}
          onChange={(e) => setCustomReason(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submitCustom()}
          placeholder={isTake ? "회수 사유 (예: 약속 안 지킴)" : "사유 (예: 심부름 도와줌)"}
          maxLength={40}
          className={`w-full h-12 px-3.5 text-[14px] ${input}`}
        />
        <div className="flex items-center gap-2">
          <div className="flex gap-1.5 flex-1">
            {[10, 20, 30, 50].map((v) => (
              <button
                key={v}
                onClick={() => setCustomPts(String(v))}
                className={`flex-1 h-11 rounded-xl text-sm font-bold transition-all active:scale-95 ${
                  parseInt(customPts, 10) === v ? (isTake ? "bg-orange-500 text-white" : `${th.bg} text-white`) : "bg-stone-100 text-stone-500"
                }`}
              >
                {v}P
              </button>
            ))}
          </div>
          <input
            value={customPts}
            onChange={(e) => setCustomPts(e.target.value.replace(/[^0-9]/g, ""))}
            inputMode="numeric"
            className={`w-16 h-11 text-center text-sm font-bold ${input}`}
          />
        </div>
        <button
          onClick={submitCustom}
          disabled={!customReason.trim() || !parseInt(customPts, 10)}
          className={`w-full h-12 rounded-2xl text-white text-sm font-extrabold transition-all active:scale-95 disabled:opacity-30 ${isTake ? "bg-orange-500" : th.bg}`}
        >
          {isTake ? `${th.realName} 포인트 ${parseInt(customPts, 10) || 0}P 회수하기` : `${th.realName}에게 지급하기`}
        </button>
      </div>

      {/* 포인트 초기화 (회수 모드에서만) */}
      {isTake && (
        <div className={`${card} p-4 space-y-2.5`}>
          <SectionLabel accent="bg-red-500">포인트 초기화</SectionLabel>
          <p className="text-[11px] text-stone-500 leading-snug">
            {th.realName}님의 보유 포인트({data[kidKey]?.points || 0}P)를 <span className="font-extrabold text-red-500">0P로 초기화</span>합니다. 되돌릴 수 없으니 신중히 사용하세요.
          </p>
          {!confirmReset ? (
            <button
              onClick={() => setConfirmReset(true)}
              disabled={(data[kidKey]?.points || 0) === 0}
              className="w-full h-12 rounded-2xl border-2 border-red-200 text-red-500 text-sm font-extrabold active:scale-95 disabled:opacity-30"
            >
              보유 포인트 초기화
            </button>
          ) : (
            <div className="flex gap-2">
              <button onClick={() => setConfirmReset(false)} className="flex-1 h-12 rounded-2xl bg-stone-100 text-stone-600 text-sm font-extrabold active:scale-95">
                취소
              </button>
              <button onClick={doReset} className="flex-1 h-12 rounded-2xl bg-red-500 text-white text-sm font-extrabold active:scale-95">
                정말 초기화
              </button>
            </div>
          )}
        </div>
      )}

      {/* 최근 지급 내역 */}
      {recent.length > 0 && (
        <section className="space-y-2">
          <SectionLabel accent="bg-stone-400">{th.realName} 최근 포인트 조정</SectionLabel>
          <div className={`${card} divide-y divide-stone-100`}>
            {recent.map((h) => (
              <div key={h.id} className="flex items-center justify-between px-4 py-2.5">
                <div className="min-w-0">
                  <p className="text-[13px] font-bold text-stone-700 truncate">{h.detail}</p>
                  <p className="text-[10px] text-stone-400 mt-0.5 tabular-nums">{h.actor} · {fmtDateTime(h.at)}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

// ═══════════ 관리자 탭 ═══════════
function AdminTab({ data, isMaster, resetUserPw, locations, exportBackup, importBackup, connected, awardBonusToKid, deductPointsFromKid, resetPointsForKid, restoreFromSafety, safetySnap }) {
  const [view, setView] = useState("log");
  const [filter, setFilter] = useState("all");
  const [confirmReset, setConfirmReset] = useState(null);

  if (!isMaster) {
    return (
      <div className={`${card} p-10 text-center space-y-3 mt-6`}>
        <div className="w-14 h-14 mx-auto rounded-2xl bg-stone-100 flex items-center justify-center text-stone-400"><LockIcon /></div>
        <div>
          <h2 className="text-xl font-extrabold text-stone-800">부모(관리자) 전용</h2>
          <p className="text-sm text-stone-500 mt-2 leading-relaxed">관리자 계정으로 로그인해야<br />볼 수 있어요</p>
        </div>
      </div>
    );
  }

  const ACTION_STYLE = {
    "추가": "text-sky-500", "수정": "text-amber-500",
    "1차 완료": "text-teal-500", "1차 취소": "text-orange-500",
    "2차 승인": "text-emerald-500", "2차 승인 취소": "text-orange-500",
    "삭제": "text-red-500",
    "보상 추가": "text-violet-500", "보상 삭제": "text-red-500", "보상 교환": "text-pink-500", "보상 수정": "text-amber-500",
    "보상 사용": "text-teal-500", "보상 사용 취소": "text-orange-500", "보상 환불": "text-emerald-500",
    "특별포인트": "text-fuchsia-500", "특별포인트 취소": "text-orange-500",
    "포인트 회수": "text-orange-500", "특별포인트 회수": "text-orange-500", "포인트 초기화": "text-red-500",
    "회원가입": "text-sky-500", "비번 초기화": "text-amber-500",
    "타이머 자동종료": "text-amber-500", "타이머 기록": "text-emerald-500",
  };

  const filtered = data.history.filter((h) => filter === "all" || h.kidKey === filter);
  const groups = [];
  filtered.forEach((h) => {
    const key = new Date(h.at).toDateString();
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(h);
    else groups.push({ key, dateMs: h.at, items: [h] });
  });

  const lastLogin = (name) => {
    const l = data.loginLogs.find((x) => x.name === name && x.ok);
    return l ? fmtDateTime(l.at) : "기록 없음";
  };

  return (
    <div className="space-y-3.5">
      <div className={`${card} p-4 flex items-center justify-between`}>
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-amber-400 flex items-center justify-center text-white"><LockIcon /></div>
          <div>
            <p className={label}>관리자</p>
            <p className="text-base font-extrabold text-stone-800">부모 콘솔</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <span className={`w-1.5 h-1.5 rounded-full ${connected ? "bg-emerald-400" : "bg-red-400"}`}></span>
          <span className="text-[10px] font-bold text-stone-400">{connected ? "연결됨" : "미연결"}</span>
        </div>
      </div>

      {/* ── 서버 상태 진단 ── */}
      <div className={`${card} p-4 space-y-2`}>
        <SectionLabel accent="bg-sky-400">서버 상태</SectionLabel>
        <div className="space-y-1">
          {[
            ["판번호(_rev)", data._rev != null ? String(data._rev) : "없음"],
            ["마지막 저장", data._updatedAt ? new Date(data._updatedAt).toLocaleString("ko-KR") : "기록 없음"],
            ["마지막 저장자", data._writer || "-"],
            ["저장한 앱 버전", data._writerVer || "구버전(표시 없음)"],
            ["최신 배포 버전", data._latestVer || "-"],
            ["이 기기 버전", APP_VERSION],
          ].map(([k, v]) => (
            <div key={k} className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-stone-500">{k}</span>
              <span className={`text-[11px] font-extrabold tabular-nums ${
                k === "저장한 앱 버전" && v !== APP_VERSION ? "text-orange-500" : "text-stone-700"
              }`}>{v}</span>
            </div>
          ))}
        </div>
        <p className="text-[10px] text-stone-400 leading-snug pt-1">
          입력할 때마다 <span className="font-bold">판번호가 올라가면 저장이 정상</span>입니다.
          그대로면 저장이 막힌 상태예요. "저장한 앱 버전"이 이 기기와 다르면 그 기기를 새로고침하세요.
        </p>
      </div>

      {/* ── 데이터 백업 ── */}
      <div className={`${card} p-4 space-y-2.5`}>
        <SectionLabel accent="bg-emerald-400" right={<span className="text-[10px] font-bold text-stone-400">권장: 가끔 저장</span>}>데이터 백업</SectionLabel>
        <p className="text-[11px] text-stone-500 leading-snug">
          현재 데이터를 파일로 내려받아 두면, 혹시 초기화되더라도 되돌릴 수 있어요.
        </p>
        <div className="flex gap-2">
          <button onClick={exportBackup} className="flex-1 h-11 rounded-xl bg-stone-800 text-white text-xs font-extrabold active:scale-95">
            백업 내보내기
          </button>
          <label className="flex-1 h-11 rounded-xl bg-stone-100 text-stone-700 text-xs font-extrabold flex items-center justify-center active:scale-95 cursor-pointer">
            백업 불러오기
            <input
              type="file"
              accept="application/json,.json"
              onChange={(e) => { const f = e.target.files && e.target.files[0]; if (f) importBackup(f); e.target.value = ""; }}
              className="hidden"
            />
          </label>
        </div>
        <p className="text-[10px] text-stone-400 leading-snug">
          ※ 불러오기는 현재 데이터를 백업 파일 내용으로 덮어씁니다(서버에도 반영). 연결이 "연결됨"일 때만 진행하세요.
        </p>
        {safetySnap && (
          <div className="pt-1 border-t border-stone-100 space-y-1.5">
            <p className="text-[11px] font-bold text-stone-500">
              이 기기 자동 사본 · {new Date(safetySnap.at).toLocaleString("ko-KR")}
            </p>
            <button onClick={restoreFromSafety} className="w-full h-11 rounded-xl border-2 border-emerald-200 text-emerald-600 text-xs font-extrabold active:scale-95">
              이 기기 사본으로 되돌리기
            </button>
            <p className="text-[10px] text-stone-400 leading-snug">
              앱이 서버에서 정상 데이터를 읽을 때마다 이 기기에 자동으로 사본을 남겨둡니다.
            </p>
          </div>
        )}
      </div>

      <div className={`${card} p-1.5 flex gap-1`}>
        {[{ id: "log", label: "변경 이력" }, { id: "bonus", label: "특별포인트" }, { id: "members", label: "회원 관리" }, { id: "location", label: "위치" }].map((v) => (
          <button key={v.id} onClick={() => setView(v.id)} className={`flex-1 h-10 rounded-full text-[11px] font-bold transition-all active:scale-95 ${
            view === v.id ? "bg-stone-800 text-white" : "text-stone-500"
          }`}>{v.label}</button>
        ))}
      </div>

      {view === "location" ? (
        <LocationView locations={locations} />
      ) : view === "bonus" ? (
        <AdminBonus data={data} awardBonusToKid={awardBonusToKid} deductPointsFromKid={deductPointsFromKid} resetPointsForKid={resetPointsForKid} />
      ) : view === "members" ? (
        <>
          <section className="space-y-2">
            <SectionLabel accent="bg-amber-400">회원 · {data.users.length}명</SectionLabel>
            {data.users.map((u) => (
              <div key={u.name} className={`${card} p-4 space-y-2.5`}>
                <div className="flex items-center gap-2">
                  <p className="text-base font-extrabold text-stone-800">{u.name}</p>
                  {u.role === "master" ? (
                    <span className="text-[9px] font-extrabold text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full">부모</span>
                  ) : (
                    <span className="text-[9px] font-extrabold text-stone-500 bg-stone-100 px-2 py-0.5 rounded-full">학생</span>
                  )}
                </div>
                <p className="text-[11px] text-stone-500 tabular-nums">
                  가입 {new Date(u.createdAt).toLocaleDateString("ko-KR")} · 최근 {lastLogin(u.name)}
                </p>
                {u.role !== "master" && (
                  confirmReset === u.name ? (
                    <div className="flex items-center gap-2">
                      <p className="text-xs text-amber-600 flex-1">비밀번호를 {RESET_PW}으로 초기화할까요?</p>
                      <button onClick={() => { resetUserPw(u.name); setConfirmReset(null); }} className="h-10 px-3 rounded-xl bg-stone-800 text-white text-xs font-extrabold active:scale-95">확인</button>
                      <button onClick={() => setConfirmReset(null)} className="h-10 px-3 rounded-xl bg-stone-100 text-stone-500 text-xs font-bold active:scale-95">취소</button>
                    </div>
                  ) : (
                    <button onClick={() => setConfirmReset(u.name)} className="w-full h-10 rounded-xl bg-stone-100 text-stone-700 text-xs font-bold active:scale-95">
                      비번 초기화
                    </button>
                  )
                )}
              </div>
            ))}
          </section>

          <section className="space-y-2">
            <SectionLabel accent="bg-stone-400">로그인 기록</SectionLabel>
            {data.loginLogs.length === 0 ? (
              <div className={`${card} p-6 text-center`}><p className="text-sm text-stone-400">아직 로그인 기록이 없어요.</p></div>
            ) : (
              <div className={`${card} divide-y divide-stone-100`}>
                {data.loginLogs.slice(0, 15).map((l) => (
                  <div key={l.id} className="flex items-center justify-between px-4 py-3">
                    <p className="text-sm font-bold text-stone-700">{l.name}</p>
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] text-stone-400 tabular-nums">{fmtDateTime(l.at)}</span>
                      <span className={`text-[10px] font-extrabold ${l.ok ? "text-emerald-500" : "text-red-500"}`}>{l.ok ? "성공" : "실패"}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      ) : (
        <>
          <div className={`${card} p-1.5 flex gap-1`}>
            {[
              { id: "all", label: "전체" },
              { id: "first", label: THEMES.first.realName },
              { id: "second", label: THEMES.second.realName },
              { id: "third", label: THEMES.third.realName },
            ].map((f) => (
              <button key={f.id} onClick={() => setFilter(f.id)} className={`flex-1 h-10 rounded-full text-[11px] font-bold transition-all active:scale-95 ${
                filter === f.id ? "bg-stone-800 text-white" : "text-stone-500"
              }`}>{f.label}</button>
            ))}
          </div>

          {groups.length === 0 ? (
            <div className={`${card} p-10 text-center`}><p className="text-sm text-stone-400">아직 기록된 이력이 없어요.</p></div>
          ) : (
            groups.map((g) => (
              <section key={g.key} className="space-y-2">
                <SectionLabel accent={THEMES[filter]?.bg || "bg-stone-400"}>{fmtDate(g.dateMs)}</SectionLabel>
                <div className={`${card} divide-y divide-stone-100`}>
                  {g.items.map((h) => {
                    const t = THEMES[h.kidKey];
                    return (
                      <div key={h.id} className="px-4 py-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`text-[10px] font-extrabold ${ACTION_STYLE[h.action] || "text-stone-500"}`}>{h.action}</span>
                          <span className="text-xs font-bold text-stone-700">{h.actor}</span>
                          {t && <span className={`text-[11px] font-bold ${t.text}`}>→ {t.realName}</span>}
                          <span className="text-[10px] text-stone-400 ml-auto tabular-nums">{fmtTime(h.at)}</span>
                        </div>
                        <p className="text-[13px] text-stone-600 mt-1 leading-snug break-all">{h.detail}</p>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </>
      )}
    </div>
  );
}

