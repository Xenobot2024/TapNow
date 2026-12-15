"use strict";

var STORAGE_KEY = "tapnow.local.v1";
var SCENE = "桌游聚会";

var FIELDS = [
  { key: "nickname", label: "昵称", group: "share", defaultOn: true, max: 20, placeholder: "这桌怎么叫你" },
  { key: "interests", label: "兴趣", group: "share", defaultOn: true, max: 60, placeholder: "今晚常玩的，例如合作本" },
  { key: "intro", label: "一句话", group: "share", defaultOn: true, max: 80, placeholder: "一句话说说你怎么玩" },
  { key: "portfolio", label: "作品或主页", group: "share", defaultOn: true, max: 80, placeholder: "只存文字，不会打开" },
  { key: "contact", label: "可选联系方式", group: "share", defaultOn: false, max: 40, placeholder: "愿意给牌友的方式，可以空" },
  { key: "phone", label: "手机号", group: "private", defaultOn: false, max: 20, placeholder: "默认不分享，可以空" },
  { key: "account", label: "私人主账号", group: "private", defaultOn: false, max: 40, placeholder: "默认不分享，可以空" }
];

var EXAMPLES = {
  a: {
    nickname: "林小满",
    interests: "阿瓦隆、合作剧本、德式经营",
    intro: "规则先讲清楚再开局，输了会复盘。",
    portfolio: "小满的规则笔记",
    contact: "局内找小满就行",
    phone: "",
    account: ""
  },
  b: {
    nickname: "周野",
    interests: "狼人杀、谁是卧底、带新人",
    intro: "这桌主持人，口袋里常备一张规则卡。",
    portfolio: "",
    contact: "",
    phone: "",
    account: ""
  }
};

var state = defaultState();
var memory = freshMemory();
var lastPaint = "";

function defaultState() {
  return {
    version: 1,
    seat: "a",
    people: { a: emptyPerson(), b: emptyPerson() },
    picks: { a: null, b: null },
    pending: null,
    snapshots: { a: [], b: [] },
    lastDecision: null
  };
}

function freshMemory() {
  return { draft: null, formError: "", live: null, tappingFrom: null, tapTimer: 0 };
}

function emptyPerson() {
  var person = {};
  FIELDS.forEach(function (field) { person[field.key] = ""; });
  return person;
}

function fieldByKey(key) {
  return FIELDS.filter(function (field) { return field.key === key; })[0];
}

function otherSeat(seat) {
  return seat === "a" ? "b" : "a";
}

function clean(value, max) {
  return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

function uid(prefix) {
  return prefix + Math.random().toString(36).slice(2, 8);
}

function formatWhen(ts) {
  var text = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).format(new Date(ts));
  return text + " 北京时间";
}

function seatName(seat) {
  var name = state.people[seat] && state.people[seat].nickname.trim();
  if (name) return name;
  return seat === "a" ? "玩家甲" : "玩家乙";
}

function hasIdentity(seat) {
  return Boolean(state.people[seat].nickname.trim());
}

function sanitizePerson(raw) {
  var person = emptyPerson();
  if (!raw || typeof raw !== "object") return person;
  FIELDS.forEach(function (field) {
    person[field.key] = clean(raw[field.key], field.max);
  });
  return person;
}

function sanitizePicks(raw) {
  if (!raw || typeof raw !== "object") return null;
  var picks = {};
  var any = false;
  FIELDS.forEach(function (field) {
    if (typeof raw[field.key] === "boolean") {
      picks[field.key] = raw[field.key];
      any = true;
    }
  });
  if (!any) return null;
  picks.nickname = true;
  return picks;
}

function sanitizeFields(raw) {
  var fields = {};
  if (!raw || typeof raw !== "object") return null;
  FIELDS.forEach(function (field) {
    var value = clean(raw[field.key], field.max);
    if (value) fields[field.key] = value;
  });
  if (!fields.nickname) return null;
  return fields;
}

function load() {
  var next = defaultState();
  try {
    var raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (!raw || raw.version !== 1) return next;
    next.seat = raw.seat === "b" ? "b" : "a";
    ["a", "b"].forEach(function (seat) {
      next.people[seat] = sanitizePerson(raw.people && raw.people[seat]);
      next.picks[seat] = sanitizePicks(raw.picks && raw.picks[seat]);
      var snaps = raw.snapshots && raw.snapshots[seat];
      next.snapshots[seat] = Array.isArray(snaps) ? snaps.map(function (snap) {
        var fields = sanitizeFields(snap && snap.fields);
        if (!fields || !snap || (snap.from !== "a" && snap.from !== "b") || snap.from === seat) return null;
        return {
          id: clean(snap.id, 40) || uid("s"),
          from: snap.from,
          fields: fields,
          savedAt: Number(snap.savedAt) || Date.now(),
          scene: SCENE
        };
      }).filter(Boolean) : [];
    });
    var pendingFields = sanitizeFields(raw.pending && raw.pending.fields);
    if (raw.pending && pendingFields && raw.pending.from !== raw.pending.to &&
        (raw.pending.from === "a" || raw.pending.from === "b") &&
        (raw.pending.to === "a" || raw.pending.to === "b")) {
      next.pending = {
        id: clean(raw.pending.id, 40) || uid("p"),
        from: raw.pending.from,
        to: raw.pending.to,
        fields: pendingFields,
        createdAt: Number(raw.pending.createdAt) || Date.now(),
        scene: SCENE
      };
    }
    var decision = raw.lastDecision;
    if (decision && (decision.decision === "accept" || decision.decision === "reject" || decision.decision === "cancel") &&
        decision.from !== decision.to) {
      next.lastDecision = {
        from: decision.from,
        to: decision.to,
        decision: decision.decision,
        at: Number(decision.at) || Date.now()
      };
    }
  } catch (error) {
    return defaultState();
  }
  return next;
}

function save() {
  var data = {
    version: 1,
    seat: state.seat,
    people: state.people,
    picks: state.picks,
    pending: state.pending,
    snapshots: state.snapshots,
    lastDecision: state.lastDecision
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (error) {
    memory.live = { seat: state.seat, text: "没能写进这台手机的本地存储。" };
  }
}

function currentRoute() {
  var hash = location.hash.replace("#", "");
  if (hash === "meet" || hash === "snaps" || hash === "edit") return { name: hash };
  if (hash.indexOf("snap-") === 0) {
    var from = hash.slice(5);
    if (from === "a" || from === "b") return { name: "detail", from: from };
  }
  return { name: "card" };
}

function go(route, keepLive) {
  if (route !== "edit") {
    memory.draft = null;
    memory.formError = "";
  }
  if (!keepLive) memory.live = null;
  if (location.hash !== "#" + route) location.hash = route;
  else render();
}

function applyDefaultPicks(seat) {
  if (!state.picks[seat]) state.picks[seat] = {};
  var pick = state.picks[seat];
  var person = state.people[seat];
  FIELDS.forEach(function (field) {
    if (typeof pick[field.key] !== "boolean") {
      pick[field.key] = Boolean(field.defaultOn && person[field.key].trim());
    }
  });
  pick.nickname = true;
}

function payloadFor(seat) {
  if (!hasIdentity(seat)) return null;
  applyDefaultPicks(seat);
  var person = state.people[seat];
  var pick = state.picks[seat];
  var fields = { nickname: person.nickname.trim() };
  FIELDS.forEach(function (field) {
    if (field.key === "nickname") return;
    var value = person[field.key].trim();
    if (pick[field.key] && value) fields[field.key] = value;
  });
  return fields;
}

function latestSnapshot(receiver, sender) {
  var list = state.snapshots[receiver].filter(function (snap) { return snap.from === sender; });
  return list.length ? list[list.length - 1] : null;
}

function snapshotsFrom(receiver, sender) {
  return state.snapshots[receiver].filter(function (snap) { return snap.from === sender; });
}

function diffFields(prev, next) {
  var rows = [];
  var same = [];
  FIELDS.forEach(function (field) {
    var before = (prev && prev[field.key]) || "";
    var after = (next && next[field.key]) || "";
    if (!before && !after) return;
    if (before === after) {
      same.push(field.label);
      return;
    }
    var kind = "改了";
    if (!before) kind = "这次新给";
    if (!after) kind = "这次没给";
    rows.push({ label: field.label, kind: kind, before: before, after: after });
  });
  return { rows: rows, same: same };
}

function el(tag, props) {
  var node = document.createElement(tag);
  var children = Array.prototype.slice.call(arguments, 2).flat(Infinity);
  if (props) {
    Object.keys(props).forEach(function (key) {
      var value = props[key];
      if (value == null || value === false) return;
      if (key === "class") node.className = value;
      else if (key === "htmlFor") node.htmlFor = value;
      else if (key.indexOf("on") === 0 && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value);
      else if (key === "checked" || key === "disabled" || key === "readOnly") node[key] = Boolean(value);
      else if (key === "value") node.value = String(value);
      else node.setAttribute(key, value === true ? "" : String(value));
    });
  }
  children.forEach(function (child) {
    if (child == null || child === false) return;
    node.appendChild(typeof child === "object" ? child : document.createTextNode(String(child)));
  });
  return node;
}

function renderFieldList(fields) {
  var rows = [];
  FIELDS.forEach(function (field) {
    if (!fields[field.key]) return;
    var label = field.label;
    if (field.group === "private") label += " · 私密";
    rows.push(el("dt", {}, label));
    rows.push(el("dd", { "data-k": field.key }, fields[field.key]));
  });
  return el("dl", { class: "fields" }, rows);
}

function renderDiff(prev, next) {
  var diff = diffFields(prev, next);
  var body = [el("h2", {}, "和上次的快照比")];
  if (!diff.rows.length) body.push(el("p", { class: "fine" }, "跟上次收下的一样。"));
  diff.rows.forEach(function (row) {
    body.push(el("div", { class: "diff" },
      el("div", { class: "pick-label" }, row.label),
      el("div", { class: "diff-kind" }, row.kind),
      el("div", {}, "上次：" + (row.before || "（没有）")),
      el("div", {}, "这次：" + (row.after || "（没有）"))
    ));
  });
  if (diff.same.length) body.push(el("p", { class: "fine" }, "没变的：" + diff.same.join("、")));
  return el("section", { class: "compare" }, body);
}

function titleFor(route) {
  if (route.name === "edit") return "写局内名片";
  if (route.name === "detail") {
    var name = "这份快照";
    var latest = latestSnapshot(state.seat, route.from);
    if (latest) name = latest.fields.nickname + "的快照";
    return name;
  }
  if (route.name === "snaps") return state.snapshots[state.seat].length ? "留下的快照" : "这桌还没有快照";
  if (route.name === "meet") {
    if (!hasIdentity(state.seat)) return "先写名片再碰";
    if (memory.tappingFrom === state.seat) return "模拟碰一碰";
    if (state.pending && state.pending.to === state.seat) return "收到一张名片";
    if (state.pending && state.pending.from === state.seat) return "模拟已经送出";
    return "这次给这桌看什么";
  }
  return hasIdentity(state.seat) ? "我的名片" : "这桌还没你的名片";
}

function statusFor(route) {
  if (route.name === "meet" || route.name === "edit") return null;
  var seat = state.seat;
  if (state.pending && state.pending.to === seat) return { route: "meet", text: "有一次碰一碰等你处理" };
  if (state.pending && state.pending.from === seat) return { route: "meet", text: "模拟已送出，等对方处理" };
  if (state.lastDecision && state.lastDecision.from === seat) {
    var text = {
      accept: "对方收下了上次送出的快照",
      reject: "对方拒绝了，没有保存",
      cancel: "对方取消了，没有保存"
    }[state.lastDecision.decision];
    return { route: "meet", text: text };
  }
  return null;
}

function renderStatus(route) {
  var status = statusFor(route);
  if (!status) return null;
  return el("button", { type: "button", class: "status", onClick: function () { go(status.route); } }, status.text);
}

function renderToast() {
  if (!memory.live || memory.live.seat !== state.seat) return null;
  return el("div", { class: "toast", role: "status" }, memory.live.text);
}

function renderCard() {
  var person = state.people[state.seat];
  if (!hasIdentity(state.seat)) {
    return [
      renderToast(),
      el("div", { class: "mark", "aria-hidden": "true" }),
      el("p", { class: "lead" }, "先起个局内昵称。玩什么、一句话、作品，想给这桌再写。")
    ].concat(el("div", { class: "actions" },
      el("button", { type: "button", class: "primary", "data-action": "create", onClick: openEdit }, "写一张名片")
    ));
  }
  return [
    renderToast(),
    el("article", { class: "card" },
      el("div", { class: "who" }, person.nickname),
      person.intro ? el("p", { class: "intro" }, person.intro) : null
    ),
    el("div", { class: "actions" },
      el("button", { type: "button", class: "primary", "data-action": "prepare", onClick: function () { go("meet"); } }, "准备这次分享"),
      el("button", { type: "button", class: "ghost", "data-action": "edit", onClick: openEdit }, "编辑")
    ),
    el("article", { class: "card" }, renderSelfFields(person))
  ];
}

function renderSelfFields(person) {
  var rows = [];
  FIELDS.forEach(function (field) {
    if (field.key === "nickname" || field.key === "intro") return;
    var value = person[field.key].trim();
    var extra = field.group === "private" || field.key === "contact" ? " · 默认不分享" : "";
    rows.push(el("dt", {}, field.label + extra));
    rows.push(el("dd", {}, value || "没写"));
  });
  return el("dl", { class: "fields" }, rows);
}

function openEdit() {
  memory.draft = Object.assign({}, state.people[state.seat]);
  memory.formError = "";
  go("edit");
}

function renderEdit() {
  var draft = memory.draft || Object.assign({}, state.people[state.seat]);
  memory.draft = draft;
  var example = EXAMPLES[state.seat];
  var publicFields = FIELDS.filter(function (field) { return field.group === "share"; });
  var privateFields = FIELDS.filter(function (field) { return field.group === "private"; });
  return el("form", {
    onSubmit: function (event) {
      event.preventDefault();
      saveIdentity(new FormData(event.target));
    }
  },
    el("p", { class: "lead" }, "只留在这台手机。作品或主页只保存文字，不会打开。"),
    el("button", {
      type: "button",
      class: "ghost",
      "data-action": "example",
      onClick: function () {
        memory.draft = Object.assign({}, example);
        memory.formError = "";
        render();
      }
    }, "填入虚构示例：" + example.nickname),
    memory.formError ? el("p", { class: "form-error", role: "alert" }, memory.formError) : null,
    publicFields.map(function (field) { return renderInput(field, draft); }),
    el("fieldset", { class: "private-box" },
      el("legend", { class: "legend" }, "默认不分享"),
      el("p", { class: "hint" }, "手机号和私人主账号默认关着，不会出现在这次交换里。"),
      privateFields.map(function (field) { return renderInput(field, draft); })
    ),
    el("div", { class: "actions" },
      el("button", { type: "submit", class: "primary", "data-action": "save" }, "保存名片"),
      el("button", { type: "button", class: "quiet", onClick: function () { go("card"); } }, "返回")
    )
  );
}

function renderInput(field, draft) {
  var control = field.key === "intro"
    ? el("textarea", { id: "f-" + field.key, name: field.key, maxlength: String(field.max), rows: "2", spellcheck: "false", autocomplete: "off" }, draft[field.key])
    : el("input", { id: "f-" + field.key, name: field.key, type: "text", maxlength: String(field.max), value: draft[field.key], placeholder: field.placeholder, spellcheck: "false", autocomplete: "off" });
  return el("label", { class: "field", htmlFor: "f-" + field.key },
    el("span", {}, field.label),
    control
  );
}

function saveIdentity(formData) {
  var person = emptyPerson();
  FIELDS.forEach(function (field) {
    person[field.key] = clean(formData.get(field.key), field.max);
  });
  if (!person.nickname) {
    memory.draft = person;
    memory.formError = "先写一个昵称。";
    render();
    return;
  }
  state.people[state.seat] = person;
  applyDefaultPicks(state.seat);
  memory.live = { seat: state.seat, text: "名片已留在这台手机。" };
  save();
  go("card", true);
}

function renderMeet() {
  if (memory.tappingFrom === state.seat) return renderTapping();
  if (state.pending && state.pending.to === state.seat) return renderIncoming();
  if (state.pending && state.pending.from === state.seat) return renderSent();
  if (!hasIdentity(state.seat)) {
    return [
      renderToast(),
      el("div", { class: "mark", "aria-hidden": "true" }),
      el("p", { class: "lead" }, "这桌要先知道怎么叫你。"),
      el("div", { class: "actions" },
        el("button", { type: "button", class: "primary", onClick: openEdit }, "去写名片")
      )
    ];
  }
  return renderPicker();
}

function renderStage(mode) {
  return el("div", { class: "stage" + (mode ? " is-" + mode : ""), "aria-hidden": "true" },
    el("div", { class: "token" }, el("span", {}, "无屏卡片")),
    el("div", { class: "handset" })
  );
}

function renderPicker() {
  applyDefaultPicks(state.seat);
  var person = state.people[state.seat];
  var pick = state.picks[state.seat];
  var payload = payloadFor(state.seat);
  var decisionLead = {
    accept: "上次对方已经收下。这次如果有变，再碰一次，对方可以对比或更新。",
    reject: "对方拒绝了，没有保存。可以改完再碰一次。",
    cancel: "对方取消了，没有保存。可以再碰一次。"
  };
  var lead = state.lastDecision && state.lastDecision.from === state.seat
    ? decisionLead[state.lastDecision.decision]
    : "只勾今晚愿意交换的。下次聚会可以改。";
  var shareFields = FIELDS.filter(function (field) { return field.group === "share"; });
  var privateFields = FIELDS.filter(function (field) { return field.group === "private"; });
  var includesPrivate = privateFields.some(function (field) { return payload && payload[field.key]; });
  return [
    renderToast(),
    el("span", { class: "sim" }, "模拟 · 不是真的 NFC"),
    el("p", { class: "lead" }, lead),
    el("p", { class: "fine" }, "不会读卡或写卡，也没有硬件加密。卡片没有屏幕，真机里由 TapNow 读写。现在只是模拟。"),
    el("div", { class: "pick-list" }, shareFields.map(function (field) { return renderPick(field, person, pick); })),
    el("h2", { class: "subhead" }, "私密字段 · 默认关闭"),
    el("div", { class: "pick-list" }, privateFields.map(function (field) { return renderPick(field, person, pick); })),
    el("section", { class: "preview" },
      el("h2", {}, "对方会看到"),
      renderFieldList(payload),
      includesPrivate ? el("p", { class: "warn-line" }, "含手机号或私人主账号。这两项默认关闭，是你这次打开的。") : null
    ),
    renderStage(""),
    el("p", { class: "caption" }, "手机靠近无屏卡片。这一下是模拟的。"),
    el("div", { class: "actions" },
      el("button", { type: "button", class: "primary", "data-action": "simulate", onClick: onSimulate }, "模拟碰一碰")
    )
  ];
}

function renderPick(field, person, pick) {
  var value = person[field.key].trim();
  var locked = field.key === "nickname";
  var disabled = locked || !value;
  var checked = locked || (Boolean(pick[field.key]) && Boolean(value));
  var hint = value || "还没写";
  if (locked) hint += " · 会一起给，对方才知道是谁";
  else if (value && !checked && field.key === "contact") hint += " · 已填写，默认这次不给";
  else if (field.group === "private") hint += " · 默认关闭";
  return el("label", { class: "pick" + (locked ? " is-locked" : "") },
    el("input", {
      type: "checkbox",
      "data-field": field.key,
      checked: checked,
      disabled: disabled,
      onChange: function () { togglePick(field.key); }
    }),
    el("span", {},
      el("span", { class: "pick-label" }, field.label),
      el("span", { class: "pick-value" }, hint)
    )
  );
}

function togglePick(key) {
  if (key === "nickname") return;
  applyDefaultPicks(state.seat);
  if (!state.people[state.seat][key].trim()) return;
  state.picks[state.seat][key] = !state.picks[state.seat][key];
  save();
  render();
  var input = document.querySelector('[data-field="' + key + '"]');
  if (input) input.focus();
}

function onSimulate() {
  if (memory.tappingFrom || state.pending) return;
  var from = state.seat;
  var fields = payloadFor(from);
  if (!fields) return;
  memory.tappingFrom = from;
  memory.live = null;
  render();
  var delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 900;
  window.clearTimeout(memory.tapTimer);
  memory.tapTimer = window.setTimeout(function () {
    memory.tappingFrom = null;
    if (state.pending) {
      render();
      return;
    }
    state.pending = {
      id: uid("p"),
      from: from,
      to: otherSeat(from),
      fields: fields,
      createdAt: Date.now(),
      scene: SCENE
    };
    state.lastDecision = null;
    memory.live = { seat: from, text: "模拟已经送出。" };
    save();
    render();
  }, delay);
}

function renderTapping() {
  var fields = payloadFor(state.seat);
  return [
    el("span", { class: "sim" }, "模拟"),
    renderStage("tapping"),
    el("p", { class: "caption" }, "手机靠近那张没有屏幕的卡片。"),
    el("p", { class: "lead" }, "正在模拟送出。不是真的 NFC，不会读卡或写卡，也没有硬件加密。"),
    fields ? renderFieldList(fields) : null
  ];
}

function renderSent() {
  return [
    renderToast(),
    el("span", { class: "sim" }, "模拟 · 不是真的 NFC"),
    renderStage("done"),
    el("p", { class: "lead" }, "对方可以确认、拒绝或取消。只有确认才会留下快照。"),
    el("p", { class: "fine" }, "对方处理完之前，不能再碰一次。已经送出的内容，不会跟着后来的修改变。"),
    renderFieldList(state.pending.fields)
  ];
}

function renderIncoming() {
  var pending = state.pending;
  var prev = latestSnapshot(state.seat, pending.from);
  var diff = prev ? diffFields(prev.fields, pending.fields) : null;
  var acceptLabel = "确认收下";
  if (prev && diff.rows.length) acceptLabel = "确认并更新快照";
  if (prev && !diff.rows.length) acceptLabel = "确认，时间记成这次";
  return [
    el("span", { class: "sim" }, "模拟收到 · " + SCENE),
    el("p", { class: "lead" }, pending.fields.nickname + " 想在这局认识你。下面是这次愿意给的内容。确认才保存。"),
    el("article", { class: "card" }, renderFieldList(pending.fields)),
    prev ? renderDiff(prev.fields, pending.fields) : el("p", { class: "fine" }, "这桌第一次收下的话，会留下一份本地快照。"),
    prev ? el("p", { class: "fine" }, "上次收下：" + formatWhen(prev.savedAt) + "。拒绝或取消都不会改掉那份快照。") : null,
    el("div", { class: "decisions" },
      el("button", { type: "button", class: "primary", "data-action": "accept", onClick: function () { decide("accept"); } }, acceptLabel),
      el("button", { type: "button", class: "reject", "data-action": "reject", onClick: function () { decide("reject"); } }, "拒绝"),
      el("button", { type: "button", class: "quiet", "data-action": "cancel", onClick: function () { decide("cancel"); } }, "取消")
    )
  ];
}

function decide(decision) {
  var pending = state.pending;
  if (!pending || pending.to !== state.seat) return;
  var prev = latestSnapshot(state.seat, pending.from);
  if (decision === "accept") {
    state.snapshots[state.seat].push({
      id: uid("s"),
      from: pending.from,
      fields: pending.fields,
      savedAt: Date.now(),
      scene: SCENE
    });
    memory.live = {
      seat: state.seat,
      text: prev ? "已换成这次的快照。上一份还在。" : "已收下，快照留在这台手机。"
    };
  } else if (decision === "reject") {
    memory.live = { seat: state.seat, text: "已拒绝，没有留下快照。" };
  } else {
    memory.live = { seat: state.seat, text: "已取消，没有保存。" };
  }
  state.lastDecision = {
    from: pending.from,
    to: pending.to,
    decision: decision,
    at: Date.now()
  };
  state.pending = null;
  save();
  if (decision === "accept") go("snaps", true);
  else render();
}

function renderSnaps() {
  var groups = groupSnapshots(state.seat);
  if (!groups.length) {
    return [
      renderToast(),
      el("div", { class: "mark", "aria-hidden": "true" }),
      el("p", { class: "lead" }, "确认收下之后，才会记在这台手机上。拒绝和取消都不会保存对方名片。")
    ];
  }
  return [renderToast()].concat(groups.map(function (group) {
    var latest = group.items[group.items.length - 1];
    var count = Object.keys(latest.fields).length;
    return el("button", {
      type: "button",
      class: "snap",
      "data-action": "open-snap",
      onClick: function () { go("snap-" + group.from); }
    },
      el("div", { class: "snap-name" }, latest.fields.nickname),
      el("div", { class: "fine" }, SCENE + " · " + formatWhen(latest.savedAt)),
      el("div", { class: "fine" }, count + " 项 · 共 " + group.items.length + " 份")
    );
  }));
}

function groupSnapshots(seat) {
  var map = {};
  state.snapshots[seat].forEach(function (snap) {
    if (!map[snap.from]) map[snap.from] = [];
    map[snap.from].push(snap);
  });
  return Object.keys(map).map(function (from) {
    return { from: from, items: map[from] };
  }).sort(function (a, b) {
    return a.items[a.items.length - 1].savedAt < b.items[b.items.length - 1].savedAt ? 1 : -1;
  });
}

function renderDetail(route) {
  var items = snapshotsFrom(state.seat, route.from);
  if (!items.length) {
    return el("div", { class: "actions" },
      el("p", { class: "lead" }, "这台手机上还没有这份快照。"),
      el("button", { type: "button", class: "ghost", onClick: function () { go("snaps"); } }, "返回快照")
    );
  }
  var latest = items[items.length - 1];
  var previous = items.length > 1 ? items[items.length - 2] : null;
  var earlier = items.slice(0, -1).reverse();
  return [
    renderToast(),
    el("p", { class: "fine" }, "当前这份 · " + formatWhen(latest.savedAt)),
    el("article", { class: "card" }, renderFieldList(latest.fields)),
    previous ? renderDiff(previous.fields, latest.fields) : el("p", { class: "fine" }, "这是这桌留下的第一份。下次再碰到同一个人，可以对比或更新。"),
    earlier.length ? el("h2", { class: "subhead" }, "更早的快照") : null,
    earlier.map(function (snap) {
      return el("article", { class: "card" },
        el("p", { class: "fine" }, formatWhen(snap.savedAt)),
        renderFieldList(snap.fields)
      );
    }),
    el("div", { class: "actions" },
      el("button", { type: "button", class: "ghost", "data-action": "back-snaps", onClick: function () { go("snaps"); } }, "返回快照")
    )
  ];
}

function renderTabs(route) {
  var items = [["card", "名片"], ["meet", "碰一碰"], ["snaps", "快照"]];
  return el("nav", { class: "tabs", role: "tablist", "aria-label": "手机里的页面" },
    items.map(function (item) {
      var id = item[0];
      var label = item[1];
      var selected = route.name === id || (route.name === "edit" && id === "card") || (route.name === "detail" && id === "snaps");
      var waiting = id === "meet" && state.pending && state.pending.to === state.seat;
      return el("button", {
        type: "button",
        role: "tab",
        "data-tab": id,
        "aria-selected": selected ? "true" : "false",
        "aria-label": waiting ? "碰一碰，有待处理" : label,
        onClick: function () { go(id); }
      }, label, waiting ? el("span", { class: "dot", "aria-hidden": "true" }) : null);
    })
  );
}

function renderPhone() {
  var route = currentRoute();
  var pending = "";
  if (state.pending && state.pending.to === state.seat) pending = "in";
  else if (state.pending && state.pending.from === state.seat) pending = "out";
  var view = route.name === "edit" ? renderEdit()
    : route.name === "meet" ? renderMeet()
    : route.name === "snaps" ? renderSnaps()
    : route.name === "detail" ? renderDetail(route)
    : renderCard();
  return el("main", {
    class: "phone",
    "data-screen": route.name === "meet" ? meetScreen() : route.name,
    "data-seat": state.seat,
    "data-pending": pending
  },
    el("header", { class: "top" },
      el("p", { class: "eyebrow" }, "TapNow · " + SCENE),
      el("h1", {}, titleFor(route)),
      el("p", { class: "scene" }, "今晚这桌")
    ),
    renderStatus(route),
    el("div", { class: "content" }, view),
    el("footer", { class: "foot" },
      el("p", { class: "protect" }, "保存在这台手机里，没有加密。保护：未实现。"),
      renderTabs(route)
    )
  );
}

function meetScreen() {
  if (!hasIdentity(state.seat)) return "meet-empty";
  if (memory.tappingFrom === state.seat) return "tapping";
  if (state.pending && state.pending.to === state.seat) return "incoming";
  if (state.pending && state.pending.from === state.seat) return "sent";
  return "picker";
}

function renderDemo() {
  var other = otherSeat(state.seat);
  return el("aside", { class: "demo", "aria-label": "演示工具" },
    el("p", { class: "demo-kicker" }, "演示工具"),
    el("p", { class: "demo-now" }, "正在看：" + seatName(state.seat) + "的手机"),
    el("div", { class: "demo-row" },
      el("button", { type: "button", class: "demo-switch", "data-action": "switch-seat", onClick: switchSeat }, "切换到" + seatName(other) + "的手机"),
      el("button", { type: "button", class: "demo-clear", "data-action": "clear", onClick: clearAll }, "清空本地演示数据")
    ),
    el("p", { class: "demo-note" }, "在同一个浏览器里切换发送方和接收方，只是演示，不是两台设备传数据。"),
    el("p", { class: "demo-note" }, "数据写在 localStorage。这是本地存储，不是加密。保护：未实现。")
  );
}

function switchSeat() {
  window.clearTimeout(memory.tapTimer);
  memory = freshMemory();
  state.seat = otherSeat(state.seat);
  save();
  if (state.pending && state.pending.to === state.seat) go("meet");
  else if (currentRoute().name === "edit" || currentRoute().name === "detail") go("card");
  else render();
}

function clearAll() {
  if (!window.confirm("清空这台浏览器里的名片和快照？")) return;
  window.clearTimeout(memory.tapTimer);
  localStorage.removeItem(STORAGE_KEY);
  state = defaultState();
  memory = freshMemory();
  go("card");
}

function render() {
  var app = document.getElementById("app");
  var prev = document.querySelector(".content");
  var prevScroll = prev ? prev.scrollTop : 0;
  var route = currentRoute();
  var paint = route.name + ":" + (route.from || "") + ":" + state.seat;
  app.replaceChildren(renderDemo(), renderPhone());
  var next = document.querySelector(".content");
  if (next && paint === lastPaint) next.scrollTop = prevScroll;
  lastPaint = paint;
  document.title = "TapNow · " + titleFor(route);
  var alert = document.querySelector(".form-error");
  if (alert && alert.scrollIntoView) alert.scrollIntoView({ block: "nearest" });
}

state = load();
window.addEventListener("hashchange", render);
render();
