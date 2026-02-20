const monthLabel = document.getElementById("monthLabel");
const calendarApp = document.querySelector(".calendar-app");
const monthView = document.getElementById("monthView");
const listView = document.getElementById("listView");
const ganttView = document.getElementById("ganttView");
const ganttShell = document.getElementById("ganttShell");
const ganttDayScaleBtn = document.getElementById("ganttDayScaleBtn");
const ganttWeekScaleBtn = document.getElementById("ganttWeekScaleBtn");
const ganttMonthScaleBtn = document.getElementById("ganttMonthScaleBtn");
const listTableHeadRow = document.getElementById("listTableHeadRow");
const listTableBody = document.getElementById("listTableBody");
const listUndoBtn = document.getElementById("listUndoBtn");
const newListEventBtn = document.getElementById("newListEventBtn");
const addListColumnBtn = document.getElementById("addListColumnBtn");
const viewMonthBtn = document.getElementById("viewMonthBtn");
const viewListBtn = document.getElementById("viewListBtn");
const viewGanttBtn = document.getElementById("viewGanttBtn");
const calendarScaleSwitch = document.getElementById("calendarScaleSwitch");
const calendarDayBtn = document.getElementById("calendarDayBtn");
const calendarWeekBtn = document.getElementById("calendarWeekBtn");
const calendarMonthBtn = document.getElementById("calendarMonthBtn");
const weekdaysRow = document.getElementById("weekdaysRow");
const calendarBoard = document.getElementById("calendarBoard");
const calendarGrid = document.getElementById("calendarGrid");
const eventLayer = document.getElementById("eventLayer");
const prevMonthBtn = document.getElementById("prevMonth");
const nextMonthBtn = document.getElementById("nextMonth");
const todayBtn = document.getElementById("todayBtn");
const eventDialog = document.getElementById("eventDialog");
const eventForm = document.getElementById("eventForm");
const cancelEventBtn = document.getElementById("cancelEventBtn");
const eventTextInput = document.getElementById("eventText");
const eventCalendarSelect = document.getElementById("eventCalendarSelect");
const dialogDateLabel = document.getElementById("dialogDateLabel");
const selectedDateEvents = document.getElementById("selectedDateEvents");
const csvFileInput = document.getElementById("csvFileInput");
const importCsvBtn = document.getElementById("importCsvBtn");
const exportIcsBtn = document.getElementById("exportIcsBtn");
const exportBackupBtn = document.getElementById("exportBackupBtn");
const importBackupBtn = document.getElementById("importBackupBtn");
const backupFileInput = document.getElementById("backupFileInput");
const importStatus = document.getElementById("importStatus");
const folderList = document.getElementById("folderList");
const addFolderBtn = document.getElementById("addFolderBtn");
const unhideAllBtn = document.getElementById("unhideAllBtn");
const eventContextMenu = document.getElementById("eventContextMenu");
const miniMonthLabel = document.getElementById("miniMonthLabel");
const miniCalendar = document.getElementById("miniCalendar");

const APP_STATE_KEY = "calendar_app_state_v3";
const LEGACY_STATE_KEY = "calendar_app_state_v2";
const LEGACY_EVENTS_KEY = "calendar_app_events_v1";
const CALENDAR_HUES = [210, 4, 130, 280, 36, 185, 333, 58, 24, 160];
const GANTT_LABEL_WIDTH = 320;
const GANTT_DAY_WIDTH = 44;
const GANTT_WEEK_WIDTH = 88;
const GANTT_MONTH_WIDTH = 124;
const GANTT_PREVIOUS_YEAR_MONTHS = 3;
const GANTT_NEXT_YEAR_MONTHS = 3;
const MAX_UNDO_STEPS = 50;

let appState = loadAppState();
let currentMonth = new Date();
currentMonth.setDate(1);
let selectedDateKey = "";
let currentView = "month";
let visibleDateKeys = [];
let monthWheelAccumulator = 0;
let ganttScrollLeft = null;
let ganttScale = "day";
let calendarScale = "month";
let collapsedGanttProjectIds = new Set();
let collapsedGanttCalendarIds = new Set();

let dragMoveState = null;
let resizeState = null;
let resizeRenderHandle = null;
let draggingCalendarId = null;
let ganttEditState = null;
let ganttInteractionMeta = null;
let selectedCalendarEventIds = new Set();
let selectedListCell = null;
let selectedListRange = null;
let listSelectionAnchor = null;
let selectedListAxis = null;
let isPointerSelectingListRange = false;
let undoStack = [];
let redoStack = [];
let lastCommittedAppStateJson = JSON.stringify(appState);

const BASE_LIST_COLUMNS = [
  { key: "projectName", label: "Project Name" },
  { key: "calendarName", label: "Calendar Name" },
  { key: "title", label: "Event Name" },
  { key: "startDate", label: "Start Date" },
  { key: "endDate", label: "End Date" },
  { key: "allDay", label: "All Day" }
];

function makeId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function formatDateKey(year, month, day) {
  const mm = String(month + 1).padStart(2, "0");
  const dd = String(day).padStart(2, "0");
  return `${year}-${mm}-${dd}`;
}

function dateFromKey(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function formatKeyFromDate(date) {
  return formatDateKey(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date, days) {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

function addMonths(date, months) {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

function diffMonths(startDate, endDate) {
  return (endDate.getFullYear() - startDate.getFullYear()) * 12 + (endDate.getMonth() - startDate.getMonth());
}

function startOfWeekMonday(date) {
  const normalized = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const offset = (normalized.getDay() + 6) % 7;
  return addDays(normalized, -offset);
}

function endOfWeekSunday(date) {
  return addDays(startOfWeekMonday(date), 6);
}

function formatGanttWeekRange(startDate, endDate) {
  const padDay = (value) => String(value).padStart(2, "0");
  const startMonth = startDate.toLocaleDateString(undefined, { month: "short" });
  const endMonth = endDate.toLocaleDateString(undefined, { month: "short" });
  const startDay = padDay(startDate.getDate());
  const endDay = padDay(endDate.getDate());

  if (
    startDate.getFullYear() === endDate.getFullYear() &&
    startDate.getMonth() === endDate.getMonth()
  ) {
    return `${startMonth} ${startDay}-${endDay}`;
  }
  return `${startMonth} ${startDay}-${endMonth} ${endDay}`;
}

function addDaysToKey(dateKey, days) {
  return formatKeyFromDate(addDays(dateFromKey(dateKey), days));
}

function formatIcsDate(dateKey) {
  return String(dateKey || "").replace(/-/g, "");
}

function formatIcsUtcTimestamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

function escapeIcsText(value) {
  return String(value || "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n/g, "\\n")
    .replace(/\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function slugifyFilenamePart(value) {
  const text = String(value || "").trim().toLowerCase();
  if (!text) {
    return "calendar";
  }
  return text.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "calendar";
}

function hueToHex(hue) {
  const h = ((Number(hue) % 360) + 360) % 360;
  const s = 0.78;
  const l = 0.46;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (h < 60) {
    r = c;
    g = x;
  } else if (h < 120) {
    r = x;
    g = c;
  } else if (h < 180) {
    g = c;
    b = x;
  } else if (h < 240) {
    g = x;
    b = c;
  } else if (h < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const toHex = (v) => {
    const n = Math.round((v + m) * 255);
    return n.toString(16).padStart(2, "0");
  };
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hexToHue(hex) {
  const raw = String(hex || "").replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(raw)) {
    return 210;
  }
  const r = parseInt(raw.slice(0, 2), 16) / 255;
  const g = parseInt(raw.slice(2, 4), 16) / 255;
  const b = parseInt(raw.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  if (!delta) {
    return 0;
  }
  let h = 0;
  if (max === r) {
    h = ((g - b) / delta) % 6;
  } else if (max === g) {
    h = (b - r) / delta + 2;
  } else {
    h = (r - g) / delta + 4;
  }
  return Math.round(h * 60 < 0 ? h * 60 + 360 : h * 60);
}

function diffDays(startKey, endKey) {
  const start = dateFromKey(startKey);
  const end = dateFromKey(endKey);
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((end - start) / msPerDay);
}

function isDateInRange(dateKey, startKey, endKey) {
  return dateKey >= startKey && dateKey <= endKey;
}

function getVisibleDatesForMonth(monthDate) {
  const anchorDate = new Date(monthDate.getFullYear(), monthDate.getMonth(), monthDate.getDate());
  const mondayOffset = (anchorDate.getDay() + 6) % 7;
  const start = addDays(anchorDate, -mondayOffset);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

function getCalendarVisibleLayout() {
  const anchorDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), currentMonth.getDate());
  if (calendarScale === "day") {
    return {
      columns: 1,
      rows: 1,
      visibleDates: [anchorDate]
    };
  }
  if (calendarScale === "week") {
    const start = startOfWeekMonday(anchorDate);
    return {
      columns: 7,
      rows: 1,
      visibleDates: Array.from({ length: 7 }, (_, i) => addDays(start, i))
    };
  }
  const monthAnchor = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
  return {
    columns: 7,
    rows: 6,
    visibleDates: getVisibleDatesForMonth(monthAnchor)
  };
}

function shiftCalendarByStep(step) {
  const anchorDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), currentMonth.getDate());
  if (calendarScale === "day") {
    currentMonth = addDays(anchorDate, step);
  } else if (calendarScale === "week") {
    currentMonth = addDays(anchorDate, step * 7);
  } else {
    currentMonth = new Date(anchorDate.getFullYear(), anchorDate.getMonth() + step, 1);
  }
}

function shiftMonthViewByWeeks(weeks) {
  if (!weeks) {
    return;
  }
  if (calendarScale === "month") {
    const next = addDays(currentMonth, weeks * 7);
    currentMonth = new Date(next.getFullYear(), next.getMonth(), next.getDate());
  } else if (calendarScale === "week") {
    shiftCalendarByStep(weeks);
  } else {
    shiftCalendarByStep(weeks);
  }
  renderCalendar();
}

function handleMonthBoardWheel(e) {
  if (currentView !== "month") {
    return;
  }

  if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || Math.abs(e.deltaY) < 2) {
    return;
  }

  e.preventDefault();
  monthWheelAccumulator += e.deltaY;
  const threshold = 80;
  const weekSteps = monthWheelAccumulator > 0
    ? Math.floor(monthWheelAccumulator / threshold)
    : Math.ceil(monthWheelAccumulator / threshold);

  if (!weekSteps) {
    return;
  }

  monthWheelAccumulator -= weekSteps * threshold;
  shiftMonthViewByWeeks(weekSteps);
}

function parseCsvRow(line) {
  const row = [];
  let value = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    const nextChar = line[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        value += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === "," && !inQuotes) {
      row.push(value.trim());
      value = "";
      continue;
    }

    value += char;
  }

  row.push(value.trim());
  return row;
}

function parseUsDate(value) {
  if (!value) {
    return null;
  }

  const parts = value.split("/");
  if (parts.length !== 3) {
    return null;
  }

  const month = Number(parts[0]);
  const day = Number(parts[1]);
  const year = Number(parts[2]);

  if (!Number.isInteger(month) || !Number.isInteger(day) || !Number.isInteger(year)) {
    return null;
  }

  const date = new Date(year, month - 1, day);
  const valid =
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day;

  return valid ? date : null;
}

function getNextHue() {
  const usedCount = appState.calendars.length;
  return CALENDAR_HUES[usedCount % CALENDAR_HUES.length];
}

function createDefaultState() {
  const folderId = makeId("folder");
  const calendarId = makeId("cal");
  return {
    folders: [{ id: folderId, name: "Personal" }],
    calendars: [{
      id: calendarId,
      folderId,
      name: "General",
      visible: true,
      hue: CALENDAR_HUES[0]
    }],
    selectedCalendarId: calendarId,
    collapsedProjectIds: [],
    listColumns: [],
    hiddenBaseColumns: [],
    events: []
  };
}

function normalizeState(state) {
  const fallback = createDefaultState();
  const folders = Array.isArray(state.folders) ? state.folders : fallback.folders;
  const calendars = Array.isArray(state.calendars) ? state.calendars : fallback.calendars;

  if (folders.length === 0 || calendars.length === 0) {
    return fallback;
  }

  const normalizedFolders = folders.map((folder, index) => ({
    id: folder.id || makeId("folder"),
    name: folder.name || `Project ${index + 1}`
  }));

  const folderIds = new Set(normalizedFolders.map((folder) => folder.id));
  const normalizedCalendars = calendars
    .filter((calendar) => folderIds.has(calendar.folderId))
    .map((calendar, index) => ({
      id: calendar.id || makeId("cal"),
      folderId: calendar.folderId,
      name: calendar.name || `Calendar ${index + 1}`,
      visible: calendar.visible !== false,
      hue: Number.isFinite(calendar.hue) ? calendar.hue : CALENDAR_HUES[index % CALENDAR_HUES.length]
    }));

  if (normalizedCalendars.length === 0) {
    return fallback;
  }

  const calendarIds = new Set(normalizedCalendars.map((calendar) => calendar.id));
  const selectedCalendarId = calendarIds.has(state.selectedCalendarId)
    ? state.selectedCalendarId
    : normalizedCalendars[0].id;
  const listColumns = Array.isArray(state.listColumns)
    ? state.listColumns
        .filter((column) => column && typeof column === "object")
        .map((column, index) => {
          const label = String(column.label || "").trim() || `Column ${index + 1}`;
          const rawKey = String(column.key || "")
            .trim()
            .toLowerCase()
            .replace(/[^a-z0-9_]+/g, "_");
          return {
            key: rawKey && !rawKey.startsWith("custom_") ? `custom_${rawKey}` : rawKey || makeId("custom"),
            label
          };
        })
    : [];
  const hiddenBaseColumns = Array.isArray(state.hiddenBaseColumns)
    ? state.hiddenBaseColumns
        .map((key) => String(key))
        .filter((key) => BASE_LIST_COLUMNS.some((column) => column.key === key))
    : [];
  const collapsedProjectIds = Array.isArray(state.collapsedProjectIds)
    ? state.collapsedProjectIds
        .map((id) => String(id))
        .filter((id) => folderIds.has(id))
    : [];

  let normalizedEvents = [];
  if (Array.isArray(state.events)) {
    normalizedEvents = normalizeRangeEvents(state.events, selectedCalendarId, calendarIds);
  } else if (state.events && typeof state.events === "object") {
    normalizedEvents = migrateDateMapEvents(state.events, selectedCalendarId, calendarIds);
  }

  return {
    folders: normalizedFolders,
    calendars: normalizedCalendars,
    selectedCalendarId,
    collapsedProjectIds,
    listColumns,
    hiddenBaseColumns,
    events: normalizedEvents
  };
}

function normalizeRangeEvents(events, fallbackCalendarId, calendarIds) {
  return events
    .map((event) => {
      if (!event || typeof event !== "object") {
        return null;
      }

      const title = typeof event.title === "string" ? event.title.trim() : "";
      const startDate = typeof event.startDate === "string" ? event.startDate : "";
      const endDate = typeof event.endDate === "string" ? event.endDate : "";
      const calendarId = calendarIds.has(event.calendarId) ? event.calendarId : fallbackCalendarId;

      if (!title || !startDate || !endDate || startDate > endDate) {
        return null;
      }

      return {
        id: event.id || makeId("event"),
        title,
        calendarId,
        startDate,
        endDate,
        allDay: event.allDay !== false,
        customFields:
          event.customFields && typeof event.customFields === "object"
            ? Object.fromEntries(
                Object.entries(event.customFields).map(([k, v]) => [String(k), String(v ?? "")])
              )
            : {}
      };
    })
    .filter(Boolean);
}

function migrateDateMapEvents(rawEvents, fallbackCalendarId, calendarIds) {
  const grouped = new Map();

  Object.entries(rawEvents).forEach(([dateKey, entries]) => {
    if (!Array.isArray(entries)) {
      return;
    }

    entries.forEach((entry) => {
      let title = "";
      let calendarId = fallbackCalendarId;

      if (typeof entry === "string") {
        title = entry.trim();
      } else if (entry && typeof entry === "object") {
        title = typeof entry.title === "string" ? entry.title.trim() : "";
        if (calendarIds.has(entry.calendarId)) {
          calendarId = entry.calendarId;
        }
      }

      if (!title) {
        return;
      }

      const key = `${calendarId}|${title}`;
      if (!grouped.has(key)) {
        grouped.set(key, new Set());
      }
      grouped.get(key).add(dateKey);
    });
  });

  const migrated = [];
  grouped.forEach((dateSet, key) => {
    const [calendarId, ...titleParts] = key.split("|");
    const title = titleParts.join("|");
    const dates = Array.from(dateSet).sort();
    if (dates.length === 0) {
      return;
    }

    let runStart = dates[0];
    let prev = dates[0];

    for (let i = 1; i <= dates.length; i += 1) {
      const current = dates[i];
      const contiguous = current && diffDays(prev, current) === 1;

      if (!contiguous) {
        migrated.push({
          id: makeId("event"),
          title,
          calendarId,
          startDate: runStart,
          endDate: prev,
          allDay: true
        });
        runStart = current;
      }

      prev = current;
    }
  });

  return migrated;
}

function loadLegacyV2State() {
  try {
    const parsed = JSON.parse(localStorage.getItem(LEGACY_STATE_KEY) || "null");
    if (!parsed || typeof parsed !== "object") {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}

function loadLegacyV1Events() {
  try {
    const parsed = JSON.parse(localStorage.getItem(LEGACY_EVENTS_KEY) || "{}");
    if (!parsed || typeof parsed !== "object") {
      return null;
    }

    const base = createDefaultState();
    base.events = migrateDateMapEvents(parsed, base.selectedCalendarId, new Set([base.selectedCalendarId]));
    return base;
  } catch {
    return null;
  }
}

function loadAppState() {
  try {
    const parsed = JSON.parse(localStorage.getItem(APP_STATE_KEY) || "null");
    if (parsed && typeof parsed === "object") {
      return normalizeState(parsed);
    }
  } catch {
    // Ignore parse errors and fall through.
  }

  const legacyState = loadLegacyV2State();
  if (legacyState) {
    const normalized = normalizeState(legacyState);
    localStorage.setItem(APP_STATE_KEY, JSON.stringify(normalized));
    return normalized;
  }

  const legacyV1 = loadLegacyV1Events();
  if (legacyV1) {
    localStorage.setItem(APP_STATE_KEY, JSON.stringify(legacyV1));
    return legacyV1;
  }

  const fallback = createDefaultState();
  localStorage.setItem(APP_STATE_KEY, JSON.stringify(fallback));
  return fallback;
}

function syncUndoControls() {
  if (listUndoBtn) {
    listUndoBtn.disabled = undoStack.length === 0;
  }
}

function syncCalendarEventSelectionState() {
  if (!selectedCalendarEventIds.size) {
    return;
  }
  const validIds = new Set(appState.events.map((event) => event.id));
  selectedCalendarEventIds.forEach((eventId) => {
    if (!validIds.has(eventId)) {
      selectedCalendarEventIds.delete(eventId);
    }
  });
}

function selectOnlyCalendarEvent(eventId) {
  selectedCalendarEventIds.clear();
  if (eventId) {
    selectedCalendarEventIds.add(eventId);
  }
}

function selectCalendarEvents(eventIds) {
  selectedCalendarEventIds.clear();
  if (!Array.isArray(eventIds)) {
    return;
  }
  eventIds.forEach((eventId) => {
    if (eventId) {
      selectedCalendarEventIds.add(eventId);
    }
  });
}

function toggleCalendarEventSelection(eventId) {
  if (!eventId) {
    return;
  }
  if (selectedCalendarEventIds.has(eventId)) {
    selectedCalendarEventIds.delete(eventId);
  } else {
    selectedCalendarEventIds.add(eventId);
  }
}

function clearSelectedCalendarEvents() {
  selectedCalendarEventIds.clear();
}

function renameEventTitle(eventObj) {
  if (!eventObj) {
    return;
  }
  const nextTitle = prompt("Edit event name:", eventObj.title || "");
  if (nextTitle === null) {
    return;
  }
  const cleanTitle = nextTitle.trim();
  if (!cleanTitle || cleanTitle === eventObj.title) {
    return;
  }
  eventObj.title = cleanTitle;
  saveAppState();
  renderCalendar();
  if (eventDialog.open && selectedDateKey) {
    renderSelectedDateEvents();
  }
}

function syncRenderedCalendarEventSelection() {
  if (!eventLayer) {
    return;
  }
  eventLayer.querySelectorAll(".event-chip").forEach((chip) => {
    const eventId = chip.dataset.eventId || "";
    chip.classList.toggle("is-selected", selectedCalendarEventIds.has(eventId));
  });
}

function saveAppState(options = {}) {
  const trackUndo = options.trackUndo !== false;
  const nextStateJson = JSON.stringify(appState);
  if (trackUndo && nextStateJson !== lastCommittedAppStateJson) {
    undoStack.push(lastCommittedAppStateJson);
    if (undoStack.length > MAX_UNDO_STEPS) {
      undoStack.shift();
    }
    redoStack = [];
  }
  localStorage.setItem(APP_STATE_KEY, nextStateJson);
  lastCommittedAppStateJson = nextStateJson;
  syncUndoControls();
  window.dispatchEvent(new CustomEvent("calendar:changed"));
}

function restoreAppStateFromJson(stateJson, options = {}) {
  let parsed = null;
  try {
    parsed = JSON.parse(stateJson);
  } catch {
    return false;
  }
  appState = normalizeState(parsed);
  if (!getCalendarById(appState.selectedCalendarId) && appState.calendars[0]) {
    appState.selectedCalendarId = appState.calendars[0].id;
  }
  syncCalendarEventSelectionState();
  hideEventContextMenu();
  saveAppState({ trackUndo: false });
  if (options.render !== false) {
    renderSidebar();
    renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
    renderCalendar();
    if (eventDialog.open && selectedDateKey) {
      renderSelectedDateEvents();
    }
  }
  return true;
}

function undoAppStateChange() {
  if (!undoStack.length) {
    return false;
  }
  const previousStateJson = undoStack.pop();
  const currentStateJson = lastCommittedAppStateJson;
  if (previousStateJson === currentStateJson) {
    syncUndoControls();
    return false;
  }
  redoStack.push(currentStateJson);
  if (redoStack.length > MAX_UNDO_STEPS) {
    redoStack.shift();
  }
  const restored = restoreAppStateFromJson(previousStateJson);
  syncUndoControls();
  return restored;
}

function redoAppStateChange() {
  if (!redoStack.length) {
    return false;
  }
  const nextStateJson = redoStack.pop();
  const currentStateJson = lastCommittedAppStateJson;
  if (nextStateJson === currentStateJson) {
    syncUndoControls();
    return false;
  }
  undoStack.push(currentStateJson);
  if (undoStack.length > MAX_UNDO_STEPS) {
    undoStack.shift();
  }
  const restored = restoreAppStateFromJson(nextStateJson);
  syncUndoControls();
  return restored;
}

function getCalendarById(calendarId) {
  return appState.calendars.find((calendar) => calendar.id === calendarId) || null;
}

function getFolderById(folderId) {
  return appState.folders.find((folder) => folder.id === folderId) || null;
}

function getVisibleCalendarIds() {
  return new Set(
    appState.calendars
      .filter((calendar) => calendar.visible)
      .map((calendar) => calendar.id)
  );
}

function selectedCalendarIdsForExport() {
  const ids = appState.calendars
    .filter((calendar) => calendar.visible)
    .map((calendar) => calendar.id);
  if (ids.length) {
    return ids;
  }
  if (appState.selectedCalendarId) {
    return [appState.selectedCalendarId];
  }
  return [];
}

function getEventsForDate(dateKey) {
  const visibleIds = getVisibleCalendarIds();
  return appState.events
    .filter((event) => visibleIds.has(event.calendarId) && isDateInRange(dateKey, event.startDate, event.endDate))
    .sort((a, b) => {
      if (a.startDate !== b.startDate) {
        return a.startDate.localeCompare(b.startDate);
      }
      return a.title.localeCompare(b.title);
    });
}

function addEventIfMissing(title, calendarId, startDate, endDate) {
  const cleanTitle = title.trim();
  if (!cleanTitle || !calendarId || startDate > endDate) {
    return false;
  }

  const exists = appState.events.some(
    (event) =>
      event.title === cleanTitle &&
      event.calendarId === calendarId &&
      event.startDate === startDate &&
      event.endDate === endDate
  );

  if (exists) {
    return false;
  }

  appState.events.push({
    id: makeId("event"),
    title: cleanTitle,
    calendarId,
    startDate,
    endDate,
    allDay: true
  });
  return true;
}

function importEventsFromCsv(csvText, calendarId) {
  const lines = csvText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length < 2) {
    return { imported: 0, invalidRows: 0 };
  }

  const headers = parseCsvRow(lines[0]).map((header) => header.toLowerCase());
  const subjectIdx = headers.indexOf("subject");
  const startDateIdx = headers.indexOf("start date");
  const endDateIdx = headers.indexOf("end date");

  if (subjectIdx === -1 || startDateIdx === -1) {
    return { imported: 0, invalidRows: lines.length - 1, missingColumns: true };
  }

  let imported = 0;
  let invalidRows = 0;

  for (let i = 1; i < lines.length; i += 1) {
    const values = parseCsvRow(lines[i]);
    const subject = (values[subjectIdx] || "").trim();
    const startDate = parseUsDate((values[startDateIdx] || "").trim());
    const endDateRaw = endDateIdx >= 0 ? (values[endDateIdx] || "").trim() : "";
    const endDate = parseUsDate(endDateRaw) || startDate;

    if (!subject || !startDate || !endDate) {
      invalidRows += 1;
      continue;
    }

    const startKey = formatKeyFromDate(startDate);
    const endKey = formatKeyFromDate(endDate);

    if (startKey > endKey) {
      invalidRows += 1;
      continue;
    }

    if (addEventIfMissing(subject, calendarId, startKey, endKey)) {
      imported += 1;
    }
  }

  if (imported > 0) {
    saveAppState();
  }

  return { imported, invalidRows };
}

function renderCalendarPicker(selectEl, selectedCalendarId) {
  selectEl.innerHTML = "";

  appState.folders.forEach((folder) => {
    const group = document.createElement("optgroup");
    group.label = folder.name;

    appState.calendars
      .filter((calendar) => calendar.folderId === folder.id)
      .forEach((calendar) => {
        const option = document.createElement("option");
        option.value = calendar.id;
        option.textContent = calendar.name;
        option.selected = calendar.id === selectedCalendarId;
        group.appendChild(option);
      });

    selectEl.appendChild(group);
  });
}

function startInlineEdit(labelEl, initialValue, onSave) {
  const input = document.createElement("input");
  input.type = "text";
  input.value = initialValue;
  input.className = "inline-edit";
  labelEl.replaceWith(input);
  input.focus();
  input.select();

  let committed = false;
  const commit = () => {
    if (committed) {
      return;
    }
    committed = true;
    const nextValue = input.value.trim();
    if (nextValue && nextValue !== initialValue) {
      onSave(nextValue);
    } else {
      renderSidebar();
    }
  };

  input.addEventListener("blur", commit);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      input.blur();
    }
    if (e.key === "Escape") {
      committed = true;
      renderSidebar();
    }
  });
}

function deleteCalendar(calendarId) {
  const calendar = appState.calendars.find((item) => item.id === calendarId);
  if (!calendar) {
    return;
  }

  const ok = confirm(`Delete calendar "${calendar.name}" and all its events?`);
  if (!ok) {
    return;
  }

  appState.calendars = appState.calendars.filter((item) => item.id !== calendarId);
  appState.events = appState.events.filter((event) => event.calendarId !== calendarId);

  if (!appState.calendars.length) {
    const folderId = appState.folders[0]?.id || makeId("folder");
    if (!appState.folders.length) {
      appState.folders.push({ id: folderId, name: "Personal" });
    }
    const calendarIdNew = makeId("cal");
    appState.calendars.push({
      id: calendarIdNew,
      folderId,
      name: "General",
      visible: true,
      hue: getNextHue()
    });
    appState.selectedCalendarId = calendarIdNew;
  } else if (!appState.calendars.some((item) => item.id === appState.selectedCalendarId)) {
    appState.selectedCalendarId = appState.calendars[0].id;
  }

  saveAppState();
  renderSidebar();
  renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
  renderCalendar();
}

function deleteFolder(folderId) {
  const folder = appState.folders.find((item) => item.id === folderId);
  if (!folder) {
    return;
  }

  const calendarsInFolder = appState.calendars.filter((item) => item.folderId === folderId);
  const ok = confirm(
    `Delete project "${folder.name}" with ${calendarsInFolder.length} calendar(s) and their events?`
  );
  if (!ok) {
    return;
  }

  const deletedCalendarIds = new Set(calendarsInFolder.map((item) => item.id));
  appState.folders = appState.folders.filter((item) => item.id !== folderId);
  appState.collapsedProjectIds = (Array.isArray(appState.collapsedProjectIds) ? appState.collapsedProjectIds : [])
    .filter((id) => id !== folderId);
  appState.calendars = appState.calendars.filter((item) => !deletedCalendarIds.has(item.id));
  appState.events = appState.events.filter((event) => !deletedCalendarIds.has(event.calendarId));

  if (!appState.folders.length) {
    appState.folders.push({ id: makeId("folder"), name: "Personal" });
  }

  if (!appState.calendars.length) {
    const newCalId = makeId("cal");
    appState.calendars.push({
      id: newCalId,
      folderId: appState.folders[0].id,
      name: "General",
      visible: true,
      hue: getNextHue()
    });
    appState.selectedCalendarId = newCalId;
  } else if (!appState.calendars.some((item) => item.id === appState.selectedCalendarId)) {
    appState.selectedCalendarId = appState.calendars[0].id;
  }

  saveAppState();
  renderSidebar();
  renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
  renderCalendar();
}

function moveCalendar(calendarId, targetFolderId, targetCalendarId = null) {
  const sourceIndex = appState.calendars.findIndex((item) => item.id === calendarId);
  if (sourceIndex === -1) {
    return;
  }

  const [moved] = appState.calendars.splice(sourceIndex, 1);
  moved.folderId = targetFolderId;

  let insertIndex = appState.calendars.length;
  if (targetCalendarId) {
    const targetIndex = appState.calendars.findIndex((item) => item.id === targetCalendarId);
    if (targetIndex !== -1) {
      insertIndex = targetIndex;
    }
  } else {
    for (let i = appState.calendars.length - 1; i >= 0; i -= 1) {
      if (appState.calendars[i].folderId === targetFolderId) {
        insertIndex = i + 1;
        break;
      }
    }
  }

  appState.calendars.splice(insertIndex, 0, moved);
  saveAppState();
  renderSidebar();
  renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
  renderCalendar();
}

function setProjectCalendarsVisibility(folderId, visible) {
  let changed = false;
  appState.calendars.forEach((calendar) => {
    if (calendar.folderId !== folderId) {
      return;
    }
    if (calendar.visible !== visible) {
      calendar.visible = visible;
      changed = true;
    }
  });
  if (!changed) {
    return false;
  }
  saveAppState();
  renderSidebar();
  renderCalendar();
  if (eventDialog.open && selectedDateKey) {
    renderSelectedDateEvents();
  }
  return true;
}

function unhideAllCalendars() {
  let changed = false;
  appState.calendars.forEach((calendar) => {
    if (!calendar.visible) {
      calendar.visible = true;
      changed = true;
    }
  });
  if (!changed) {
    return false;
  }
  saveAppState();
  renderSidebar();
  renderCalendar();
  if (eventDialog.open && selectedDateKey) {
    renderSelectedDateEvents();
  }
  return true;
}

function renderSidebar() {
  folderList.innerHTML = "";
  const collapsedProjectIds = new Set(
    Array.isArray(appState.collapsedProjectIds) ? appState.collapsedProjectIds : []
  );
  if (unhideAllBtn) {
    const hasHiddenCalendars = appState.calendars.some((calendar) => !calendar.visible);
    unhideAllBtn.disabled = !hasHiddenCalendars;
  }

  appState.folders.forEach((folder) => {
    const isCollapsed = collapsedProjectIds.has(folder.id);
    const projectCalendars = appState.calendars.filter((calendar) => calendar.folderId === folder.id);
    const hasVisibleCalendars = projectCalendars.some((calendar) => calendar.visible);
    const card = document.createElement("section");
    card.className = "folder-card";
    if (isCollapsed) {
      card.classList.add("collapsed");
    }
    card.dataset.folderId = folder.id;

    card.addEventListener("dragover", (e) => {
      if (!draggingCalendarId) {
        return;
      }
      e.preventDefault();
      card.classList.add("drop-target");
    });
    card.addEventListener("dragleave", () => {
      card.classList.remove("drop-target");
    });
    card.addEventListener("drop", (e) => {
      if (!draggingCalendarId) {
        return;
      }
      e.preventDefault();
      card.classList.remove("drop-target");
      moveCalendar(draggingCalendarId, folder.id, null);
      draggingCalendarId = null;
    });

    const head = document.createElement("div");
    head.className = "folder-head";

    const titleWrap = document.createElement("div");
    titleWrap.className = "folder-title";

    const collapseBtn = document.createElement("button");
    collapseBtn.type = "button";
    collapseBtn.className = "icon-btn collapse-btn";
    collapseBtn.title = isCollapsed ? "Expand project" : "Collapse project";
    collapseBtn.textContent = isCollapsed ? "▸" : "▾";
    collapseBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (collapsedProjectIds.has(folder.id)) {
        collapsedProjectIds.delete(folder.id);
      } else {
        collapsedProjectIds.add(folder.id);
      }
      appState.collapsedProjectIds = Array.from(collapsedProjectIds);
      saveAppState();
      renderSidebar();
    });

    const name = document.createElement("div");
    name.className = "folder-name";
    name.textContent = folder.name;
    name.addEventListener("dblclick", (e) => {
      e.stopPropagation();
      startInlineEdit(name, folder.name, (nextName) => {
        folder.name = nextName;
        saveAppState();
        renderSidebar();
        renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
      });
    });
    name.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      e.stopPropagation();
      startInlineEdit(name, folder.name, (nextName) => {
        folder.name = nextName;
        saveAppState();
        renderSidebar();
        renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
      });
    });

    titleWrap.append(collapseBtn, name);

    const actions = document.createElement("div");
    actions.className = "inline-actions";

    const addCalendarBtn = document.createElement("button");
    addCalendarBtn.type = "button";
    addCalendarBtn.className = "icon-btn";
    addCalendarBtn.title = "Add calendar";
    addCalendarBtn.textContent = "+";
    addCalendarBtn.addEventListener("click", () => addCalendar(folder.id));

    const toggleProjectVisibilityBtn = document.createElement("button");
    toggleProjectVisibilityBtn.type = "button";
    toggleProjectVisibilityBtn.className = "icon-btn project-visibility-btn";
    toggleProjectVisibilityBtn.textContent = hasVisibleCalendars ? "Hide" : "Show";
    toggleProjectVisibilityBtn.title = hasVisibleCalendars
      ? "Hide all calendars in this project"
      : "Show all calendars in this project";
    toggleProjectVisibilityBtn.disabled = projectCalendars.length === 0;
    toggleProjectVisibilityBtn.addEventListener("click", () => {
      setProjectCalendarsVisibility(folder.id, !hasVisibleCalendars);
    });

    const deleteFolderBtn = document.createElement("button");
    deleteFolderBtn.type = "button";
    deleteFolderBtn.className = "icon-btn danger";
    deleteFolderBtn.title = "Delete project";
    deleteFolderBtn.textContent = "\u00d7";
    deleteFolderBtn.addEventListener("click", () => deleteFolder(folder.id));

    actions.append(addCalendarBtn, toggleProjectVisibilityBtn, deleteFolderBtn);
    head.append(titleWrap, actions);

    const items = document.createElement("div");
    items.className = "calendar-items";
    items.hidden = isCollapsed;

    projectCalendars.forEach((calendar) => {
        const row = document.createElement("div");
        row.className = "calendar-item";
        row.draggable = true;
        row.dataset.calendarId = calendar.id;

        if (calendar.id === appState.selectedCalendarId) {
          row.classList.add("selected");
        }

        row.addEventListener("dragstart", (e) => {
          draggingCalendarId = calendar.id;
          row.classList.add("dragging");
          e.dataTransfer.effectAllowed = "move";
          e.dataTransfer.setData("text/plain", calendar.id);
        });
        row.addEventListener("dragend", () => {
          draggingCalendarId = null;
          row.classList.remove("dragging");
          folderList.querySelectorAll(".drop-target").forEach((item) => item.classList.remove("drop-target"));
        });
        row.addEventListener("dragover", (e) => {
          if (!draggingCalendarId || draggingCalendarId === calendar.id) {
            return;
          }
          e.preventDefault();
          row.classList.add("drop-target");
        });
        row.addEventListener("dragleave", () => {
          row.classList.remove("drop-target");
        });
        row.addEventListener("drop", (e) => {
          if (!draggingCalendarId || draggingCalendarId === calendar.id) {
            return;
          }
          e.preventDefault();
          row.classList.remove("drop-target");
          moveCalendar(draggingCalendarId, folder.id, calendar.id);
          draggingCalendarId = null;
        });

        const dot = document.createElement("span");
        dot.className = "calendar-dot";
        dot.style.background = `hsl(${calendar.hue}, 78%, 46%)`;

        const nameBtn = document.createElement("button");
        nameBtn.type = "button";
        nameBtn.className = "calendar-name";
        nameBtn.textContent = calendar.name;
        nameBtn.addEventListener("click", () => {
          const changed = appState.selectedCalendarId !== calendar.id;
          appState.selectedCalendarId = calendar.id;
          saveAppState();
          renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
          if (changed) {
            folderList
              .querySelectorAll(".calendar-item.selected")
              .forEach((item) => item.classList.remove("selected"));
            row.classList.add("selected");
          }
        });
        nameBtn.addEventListener("dblclick", (e) => {
          e.preventDefault();
          e.stopPropagation();
          startInlineEdit(nameBtn, calendar.name, (nextName) => {
            calendar.name = nextName;
            saveAppState();
            renderSidebar();
            renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
            renderCalendar();
          });
        });
        nameBtn.addEventListener("contextmenu", (e) => {
          e.preventDefault();
          e.stopPropagation();
          startInlineEdit(nameBtn, calendar.name, (nextName) => {
            calendar.name = nextName;
            saveAppState();
            renderSidebar();
            renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
            renderCalendar();
          });
        });

        const trailing = document.createElement("div");
        trailing.className = "inline-actions";

        const visibilityToggle = document.createElement("input");
        visibilityToggle.className = "calendar-toggle";
        visibilityToggle.type = "checkbox";
        visibilityToggle.checked = calendar.visible;
        visibilityToggle.title = calendar.visible ? "Hide calendar" : "Show calendar";
        visibilityToggle.addEventListener("change", () => {
          calendar.visible = visibilityToggle.checked;
          saveAppState();
          renderCalendar();
        });

        const colorInput = document.createElement("input");
        colorInput.type = "color";
        colorInput.className = "calendar-color";
        colorInput.value = hueToHex(calendar.hue);
        colorInput.title = "Change calendar color";
        colorInput.addEventListener("input", () => {
          calendar.hue = hexToHue(colorInput.value);
          saveAppState();
          renderSidebar();
          renderCalendar();
        });

        const deleteCalendarBtn = document.createElement("button");
        deleteCalendarBtn.type = "button";
        deleteCalendarBtn.className = "icon-btn danger";
        deleteCalendarBtn.title = "Delete calendar";
        deleteCalendarBtn.textContent = "\u00d7";
        deleteCalendarBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          deleteCalendar(calendar.id);
        });

        trailing.append(visibilityToggle, colorInput, deleteCalendarBtn);
        row.append(dot, nameBtn, trailing);
        items.appendChild(row);
      });

    card.append(head, items);
    folderList.appendChild(card);
  });
}

function formatDisplayDate(dateKey) {
  const date = dateFromKey(dateKey);
  return `${date.getMonth() + 1}/${date.getDate()}/${date.getFullYear()}`;
}

function getCalendarsForFolder(folderId) {
  return appState.calendars.filter((calendar) => calendar.folderId === folderId);
}

function getListColumns() {
  const hidden = new Set(Array.isArray(appState.hiddenBaseColumns) ? appState.hiddenBaseColumns : []);
  const base = BASE_LIST_COLUMNS.filter((column) => !hidden.has(column.key));
  const custom = Array.isArray(appState.listColumns) ? appState.listColumns : [];
  return [...base, ...custom];
}

function makeCustomColumnKey(label) {
  const base = String(label || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "") || "column";
  const used = new Set(getListColumns().map((column) => column.key));
  let key = `custom_${base}`;
  let i = 2;
  while (used.has(key)) {
    key = `custom_${base}_${i}`;
    i += 1;
  }
  return key;
}

function ensureEventDefaults(event) {
  if (typeof event.allDay !== "boolean") {
    event.allDay = true;
  }
  if (!event.customFields || typeof event.customFields !== "object") {
    event.customFields = {};
  }
}

function normalizeDateText(value) {
  const text = String(value || "").trim();
  if (!text) {
    return "";
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    return text;
  }
  const parsed = parseUsDate(text);
  return parsed ? formatKeyFromDate(parsed) : "";
}

function normalizeAllDayText(value) {
  const text = String(value || "").trim().toLowerCase();
  return !(text === "false" || text === "0" || text === "no");
}

function getOrCreateFolderByName(name) {
  const clean = String(name || "").trim() || "Personal";
  let folder = appState.folders.find((item) => item.name.toLowerCase() === clean.toLowerCase());
  if (!folder) {
    folder = { id: makeId("folder"), name: clean };
    appState.folders.push(folder);
  }
  return folder;
}

function getOrCreateCalendarByName(folderId, name) {
  const clean = String(name || "").trim() || "General";
  let calendar = appState.calendars.find(
    (item) => item.folderId === folderId && item.name.toLowerCase() === clean.toLowerCase()
  );
  if (!calendar) {
    calendar = { id: makeId("cal"), folderId, name: clean, visible: true, hue: getNextHue() };
    appState.calendars.push(calendar);
  }
  return calendar;
}

function getListRowValue(event, key) {
  ensureEventDefaults(event);
  const calendar = getCalendarById(event.calendarId);
  const folder = calendar ? getFolderById(calendar.folderId) : null;

  if (key === "projectName") {
    return folder ? folder.name : "";
  }
  if (key === "calendarName") {
    return calendar ? calendar.name : "";
  }
  if (key === "title") {
    return event.title;
  }
  if (key === "startDate") {
    return event.startDate;
  }
  if (key === "endDate") {
    return event.endDate;
  }
  if (key === "allDay") {
    return event.allDay ? "TRUE" : "FALSE";
  }
  if (key.startsWith("custom_")) {
    return String(event.customFields[key] || "");
  }
  return "";
}

function applyListCellValue(event, key, rawValue) {
  const value = String(rawValue ?? "").trim();
  ensureEventDefaults(event);

  if (key === "projectName") {
    const currentCalendar = getCalendarById(event.calendarId);
    const folder = getOrCreateFolderByName(value);
    const calendarName = currentCalendar ? currentCalendar.name : "General";
    const calendar = getOrCreateCalendarByName(folder.id, calendarName);
    event.calendarId = calendar.id;
    return;
  }

  if (key === "calendarName") {
    const currentCalendar = getCalendarById(event.calendarId);
    const folderId = currentCalendar ? currentCalendar.folderId : appState.folders[0].id;
    const calendar = getOrCreateCalendarByName(folderId, value);
    event.calendarId = calendar.id;
    return;
  }

  if (key === "title") {
    if (value) {
      event.title = value;
    }
    return;
  }

  if (key === "startDate") {
    const date = normalizeDateText(value);
    if (!date) {
      return;
    }
    event.startDate = date;
    if (event.endDate < event.startDate) {
      event.endDate = event.startDate;
    }
    return;
  }

  if (key === "endDate") {
    const date = normalizeDateText(value);
    if (!date) {
      return;
    }
    event.endDate = date;
    if (event.endDate < event.startDate) {
      event.startDate = event.endDate;
    }
    return;
  }

  if (key === "allDay") {
    event.allDay = normalizeAllDayText(value);
    return;
  }

  if (key.startsWith("custom_")) {
    event.customFields[key] = value;
  }
}

function exportCalendarRowsForSheet() {
  return appState.events.map((event) => {
    const calendar = getCalendarById(event.calendarId);
    const folder = calendar ? getFolderById(calendar.folderId) : null;
    return {
      project_name: folder ? folder.name : "Personal",
      calendar_name: calendar ? calendar.name : "General",
      event_name: event.title || "",
      start_date: event.startDate || "",
      end_date: event.endDate || "",
      all_day: event.allDay ? "TRUE" : "FALSE"
    };
  });
}

function getCalendarNamesForSheet(projectName = "") {
  const normalizedProject = String(projectName || "").trim().toLowerCase();
  const calendars = (appState.calendars || []).filter((calendar) => {
    if (!normalizedProject) {
      return true;
    }
    const folder = getFolderById(calendar.folderId);
    const folderName = String((folder && folder.name) || "").trim().toLowerCase();
    return folderName === normalizedProject;
  });

  const names = Array.from(new Set(
    calendars
      .map((calendar) => String(calendar.name || "").trim())
      .filter(Boolean)
  ));
  names.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  if (!normalizedProject && !names.length) {
    names.push("General");
  }
  return names;
}

function getProjectNamesForSheet() {
  const names = Array.from(new Set(
    (appState.folders || [])
      .map((folder) => String(folder.name || "").trim())
      .filter(Boolean)
  ));
  names.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
  if (!names.length) {
    names.push("Personal");
  }
  return names;
}

function buildIcsForCalendar(calendarId) {
  const calendar = getCalendarById(calendarId);
  if (!calendar) {
    return { text: "", eventCount: 0, calendarName: "calendar", folderName: "" };
  }

  const folder = getFolderById(calendar.folderId);
  const selectedEvents = appState.events
    .filter((event) => event.calendarId === calendarId)
    .sort((a, b) => {
      if (a.startDate !== b.startDate) {
        return a.startDate.localeCompare(b.startDate);
      }
      if (a.endDate !== b.endDate) {
        return a.endDate.localeCompare(b.endDate);
      }
      return a.title.localeCompare(b.title);
    });

  const calName = calendar.name || "Calendar";
  const dtStamp = formatIcsUtcTimestamp(new Date());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Calendar App//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(calName)}`
  ];

  selectedEvents.forEach((eventObj, index) => {
    const title = String(eventObj.title || "").trim() || "Untitled Event";
    const startKey = eventObj.startDate || formatKeyFromDate(new Date());
    const rawEndKey = eventObj.endDate || startKey;
    const endKey = rawEndKey < startKey ? startKey : rawEndKey;
    const endExclusive = addDaysToKey(endKey, 1);
    const uidBase = String(eventObj.id || `event_${index}`) || `event_${index}`;
    const descParts = [];

    if (folder) {
      descParts.push(`Project: ${folder.name}`);
    }
    if (calendar) {
      descParts.push(`Calendar: ${calendar.name}`);
    }

    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${escapeIcsText(`${uidBase}@calendar-app.local`)}`);
    lines.push(`DTSTAMP:${dtStamp}`);
    lines.push(`SUMMARY:${escapeIcsText(title)}`);
    lines.push(`DTSTART;VALUE=DATE:${formatIcsDate(startKey)}`);
    lines.push(`DTEND;VALUE=DATE:${formatIcsDate(endExclusive)}`);
    if (calendar) {
      lines.push(`CATEGORIES:${escapeIcsText(calendar.name)}`);
    }
    if (descParts.length) {
      lines.push(`DESCRIPTION:${escapeIcsText(descParts.join("\n"))}`);
    }
    lines.push("END:VEVENT");
  });

  lines.push("END:VCALENDAR");
  return {
    text: `${lines.join("\r\n")}\r\n`,
    eventCount: selectedEvents.length,
    calendarName: calName,
    folderName: folder ? folder.name : ""
  };
}

function downloadIcs(text, filename) {
  const blob = new Blob([text], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function downloadJsonBackup(payload, filename) {
  const text = JSON.stringify(payload, null, 2);
  const blob = new Blob([text], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function exportJsonBackup() {
  const today = formatKeyFromDate(new Date()).replace(/-/g, "");
  const payload = {
    format: "calendar_app_backup_v1",
    exportedAt: new Date().toISOString(),
    appState
  };
  downloadJsonBackup(payload, `calendar-backup-${today}.json`);
  importStatus.textContent = "Backup exported.";
}

async function importJsonBackup(file) {
  if (!file) {
    return;
  }
  let parsed = null;
  try {
    const text = await file.text();
    parsed = JSON.parse(text);
  } catch {
    alert("Invalid backup file.");
    return;
  }
  const sourceState = parsed && typeof parsed === "object" && parsed.appState ? parsed.appState : parsed;
  if (!sourceState || typeof sourceState !== "object") {
    alert("Invalid backup payload.");
    return;
  }
  appState = normalizeState(sourceState);
  if (!getCalendarById(appState.selectedCalendarId) && appState.calendars[0]) {
    appState.selectedCalendarId = appState.calendars[0].id;
  }
  clearSelectedCalendarEvents();
  undoStack = [];
  redoStack = [];
  saveAppState({ trackUndo: false });
  renderSidebar();
  renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
  renderCalendar();
  if (eventDialog.open && selectedDateKey) {
    renderSelectedDateEvents();
  }
  importStatus.textContent = "Backup imported.";
}

function exportSelectedCalendarsToIcs() {
  const calendarIds = selectedCalendarIdsForExport();
  if (!calendarIds.length) {
    alert("No calendars selected. Check at least one calendar in the sidebar.");
    return;
  }

  let exportedCalendarCount = 0;
  let exportedEventCount = 0;
  const dateStamp = formatIcsDate(formatKeyFromDate(new Date()));

  calendarIds.forEach((calendarId, index) => {
    const { text, eventCount, calendarName, folderName } = buildIcsForCalendar(calendarId);
    if (!eventCount) {
      return;
    }
    const fileBase = slugifyFilenamePart(`${folderName ? `${folderName}-` : ""}${calendarName}`);
    const filename = `${fileBase}-${dateStamp}.ics`;
    setTimeout(() => {
      downloadIcs(text, filename);
    }, index * 120);
    exportedCalendarCount += 1;
    exportedEventCount += eventCount;
  });

  if (!exportedEventCount) {
    alert("No events found in selected calendars.");
    return;
  }
  importStatus.textContent = `Exported ${exportedEventCount} events from ${exportedCalendarCount} calendars as separate .ics files.`;
}

function applySheetRowsToCalendar(rows) {
  if (!Array.isArray(rows)) {
    return;
  }

  const nextEvents = [];
  rows.forEach((row) => {
    const title = String(row.event_name || "").trim();
    if (!title) {
      return;
    }

    const projectName = String(row.project_name || "").trim() || "Personal";
    const calendarName = String(row.calendar_name || "").trim() || "General";
    const startDate = normalizeDateText(row.start_date) || formatKeyFromDate(new Date());
    const endDateRaw = normalizeDateText(row.end_date) || startDate;
    const endDate = endDateRaw < startDate ? startDate : endDateRaw;
    const allDay = normalizeAllDayText(row.all_day);

    const folder = getOrCreateFolderByName(projectName);
    const calendar = getOrCreateCalendarByName(folder.id, calendarName);

    nextEvents.push({
      id: makeId("event"),
      title,
      calendarId: calendar.id,
      startDate,
      endDate,
      allDay
    });
  });

  if (nextEvents.length === 0) {
    return;
  }

  appState.events = nextEvents;
  if (!getCalendarById(appState.selectedCalendarId) && appState.calendars.length) {
    appState.selectedCalendarId = appState.calendars[0].id;
  }
  saveAppState();
  renderSidebar();
  renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
  renderCalendar();
}

function getVisibleListRows() {
  const visibleCalendarIds = getVisibleCalendarIds();
  return appState.events.filter((event) => visibleCalendarIds.has(event.calendarId));
}

function getEventByListRow(rowIndex) {
  const rows = getVisibleListRows();
  return rows[rowIndex] || null;
}

function clearListCellSelection() {
  listTableBody.querySelectorAll(".sheet-cell.selected, .sheet-cell.active").forEach((cell) => {
    cell.classList.remove("selected");
    cell.classList.remove("active");
  });
  listTableBody.querySelectorAll(".row-number.selected").forEach((cell) => {
    cell.classList.remove("selected");
  });
  if (listTableHeadRow) {
    listTableHeadRow.querySelectorAll("th.selected").forEach((cell) => {
      cell.classList.remove("selected");
    });
  }
}

function getMaxListRow() {
  return Math.max(0, getVisibleListRows().length - 1);
}

function getMaxListCol() {
  return Math.max(0, getListColumns().length - 1);
}

function clampListCell(row, col) {
  return {
    row: Math.max(0, Math.min(getMaxListRow(), row)),
    col: Math.max(0, Math.min(getMaxListCol(), col))
  };
}

function getListCellElement(row, col) {
  return listTableBody.querySelector(`.sheet-cell[data-row="${row}"][data-col="${col}"]`);
}

function getListSelectionBounds(range) {
  return {
    startRow: Math.min(range.anchorRow, range.focusRow),
    endRow: Math.max(range.anchorRow, range.focusRow),
    startCol: Math.min(range.anchorCol, range.focusCol),
    endCol: Math.max(range.anchorCol, range.focusCol)
  };
}

function applySelectionClasses() {
  clearListCellSelection();
  if (!selectedListRange) {
    return;
  }
  const bounds = getListSelectionBounds(selectedListRange);
  for (let row = bounds.startRow; row <= bounds.endRow; row += 1) {
    for (let col = bounds.startCol; col <= bounds.endCol; col += 1) {
      const cell = getListCellElement(row, col);
      if (cell) {
        cell.classList.add("selected");
      }
    }
  }
  const active = getListCellElement(selectedListRange.focusRow, selectedListRange.focusCol);
  if (active) {
    active.classList.add("active");
  }
  if (selectedListAxis && selectedListAxis.type === "row") {
    const rowHead = listTableBody.querySelector(`.row-number[data-row="${selectedListAxis.index}"]`);
    if (rowHead) {
      rowHead.classList.add("selected");
    }
  }
  if (selectedListAxis && selectedListAxis.type === "col" && listTableHeadRow) {
    const colHead = listTableHeadRow.querySelector(`th[data-col="${selectedListAxis.index}"]`);
    if (colHead) {
      colHead.classList.add("selected");
    }
  }
}

function setListSelection(anchorRow, anchorCol, focusRow, focusCol, options = {}) {
  const anchor = clampListCell(anchorRow, anchorCol);
  const focus = clampListCell(focusRow, focusCol);
  selectedListRange = {
    anchorRow: anchor.row,
    anchorCol: anchor.col,
    focusRow: focus.row,
    focusCol: focus.col
  };
  listSelectionAnchor = { row: anchor.row, col: anchor.col };
  selectedListCell = { row: focus.row, col: focus.col };
  if (!options.keepAxisSelection) {
    selectedListAxis = null;
  }
  applySelectionClasses();
  if (options.focus !== false) {
    const cell = getListCellElement(focus.row, focus.col);
    if (cell) {
      cell.focus({ preventScroll: !!options.preventScroll });
    }
  }
}

function setListAxisSelection(type, index, options = {}) {
  const maxRow = getMaxListRow();
  const maxCol = getMaxListCol();
  if (type === "row") {
    const row = Math.max(0, Math.min(maxRow, index));
    selectedListAxis = { type: "row", index: row };
    setListSelection(row, 0, row, maxCol, { focus: options.focus !== false, keepAxisSelection: true });
    return;
  }
  if (type === "col") {
    const col = Math.max(0, Math.min(maxCol, index));
    selectedListAxis = { type: "col", index: col };
    setListSelection(0, col, maxRow, col, { focus: options.focus !== false, keepAxisSelection: true });
  }
}

function selectListCell(cell, options = {}) {
  const row = Number(cell.dataset.row);
  const col = Number(cell.dataset.col);
  setListSelection(row, col, row, col, options);
}

function getSelectedListMatrix() {
  if (!selectedListRange) {
    return [];
  }
  const columns = getListColumns();
  const bounds = getListSelectionBounds(selectedListRange);
  const matrix = [];
  for (let row = bounds.startRow; row <= bounds.endRow; row += 1) {
    const event = getEventByListRow(row);
    if (!event) {
      matrix.push([]);
      continue;
    }
    const rowValues = [];
    for (let col = bounds.startCol; col <= bounds.endCol; col += 1) {
      const column = columns[col];
      rowValues.push(column ? getListRowValue(event, column.key) : "");
    }
    matrix.push(rowValues);
  }
  return matrix;
}

function clearSelectedListCells() {
  if (!selectedListRange) {
    return;
  }
  const columns = getListColumns();
  const bounds = getListSelectionBounds(selectedListRange);
  for (let row = bounds.startRow; row <= bounds.endRow; row += 1) {
    const event = getEventByListRow(row);
    if (!event) {
      continue;
    }
    for (let col = bounds.startCol; col <= bounds.endCol; col += 1) {
      const column = columns[col];
      if (!column) {
        continue;
      }
      applyListCellValue(event, column.key, "");
    }
  }
  saveAppState();
  renderSidebar();
  renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
  renderCalendar();
  renderListView();
}

function renderListTableHeader() {
  if (!listTableHeadRow) {
    return;
  }
  const columns = getListColumns();
  listTableHeadRow.innerHTML = "";
  const indexHead = document.createElement("th");
  indexHead.textContent = "#";
  indexHead.title = "Select all";
  indexHead.addEventListener("click", () => {
    selectedListAxis = null;
    setListSelection(0, 0, getMaxListRow(), getMaxListCol(), { focus: false });
  });
  listTableHeadRow.appendChild(indexHead);
  columns.forEach((column, colIndex) => {
    const th = document.createElement("th");
    th.textContent = column.label;
    th.dataset.col = String(colIndex);
    th.title = `Select column "${column.label}"`;
    th.addEventListener("click", () => {
      setListAxisSelection("col", colIndex, { focus: false });
    });
    listTableHeadRow.appendChild(th);
  });
}

function ensureListColumnCount(requiredCount) {
  const currentCount = getListColumns().length;
  if (requiredCount <= currentCount) {
    return;
  }
  if (!Array.isArray(appState.listColumns)) {
    appState.listColumns = [];
  }
  for (let i = currentCount; i < requiredCount; i += 1) {
    const label = `Column ${i + 1}`;
    appState.listColumns.push({ key: makeCustomColumnKey(label), label });
  }
}

function deleteSelectedListRows() {
  if (!selectedListRange) {
    return;
  }
  const bounds = getListSelectionBounds(selectedListRange);
  const rows = getVisibleListRows();
  const deleteIds = new Set();
  for (let row = bounds.startRow; row <= bounds.endRow; row += 1) {
    const event = rows[row];
    if (event) {
      deleteIds.add(event.id);
    }
  }
  if (!deleteIds.size) {
    return;
  }
  appState.events = appState.events.filter((event) => !deleteIds.has(event.id));
  saveAppState();
  renderSidebar();
  renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
  renderCalendar();
  renderListView();
  if (getVisibleListRows().length > 0) {
    const nextRow = Math.max(0, Math.min(bounds.startRow, getMaxListRow()));
    setListSelection(nextRow, 0, nextRow, 0);
  }
}

function deleteSelectedListColumns() {
  if (!selectedListRange) {
    return;
  }
  const columns = getListColumns();
  const bounds = getListSelectionBounds(selectedListRange);
  const targetColumns = [];
  for (let col = bounds.startCol; col <= bounds.endCol; col += 1) {
    if (columns[col]) {
      targetColumns.push(columns[col]);
    }
  }
  if (!targetColumns.length) {
    return;
  }
  if (targetColumns.length >= columns.length) {
    return;
  }

  const hiddenBase = new Set(Array.isArray(appState.hiddenBaseColumns) ? appState.hiddenBaseColumns : []);
  const customByKey = new Set(targetColumns.map((column) => column.key));

  targetColumns.forEach((column) => {
    if (column.key.startsWith("custom_")) {
      return;
    }
    hiddenBase.add(column.key);
  });

  appState.listColumns = (Array.isArray(appState.listColumns) ? appState.listColumns : []).filter(
    (column) => !customByKey.has(column.key)
  );
  appState.hiddenBaseColumns = Array.from(hiddenBase);

  appState.events.forEach((event) => {
    ensureEventDefaults(event);
    targetColumns.forEach((column) => {
      if (column.key.startsWith("custom_")) {
        delete event.customFields[column.key];
      }
    });
  });

  saveAppState();
  renderListView();
}

function renderListView() {
  if (!listTableBody) {
    return;
  }

  renderListTableHeader();
  const columns = getListColumns();
  const previousSelection = selectedListRange ? { ...selectedListRange } : null;
  const rows = getVisibleListRows();
  listTableBody.innerHTML = "";

  if (!rows.length) {
    selectedListCell = null;
    selectedListRange = null;
    listSelectionAnchor = null;
    const tr = document.createElement("tr");
    const td = document.createElement("td");
    td.colSpan = columns.length + 1;
    td.textContent = "No events found for visible calendars.";
    tr.appendChild(td);
    listTableBody.appendChild(tr);
    return;
  }

  rows.forEach((event, rowIndex) => {
    ensureEventDefaults(event);
    const tr = document.createElement("tr");
    const rowHead = document.createElement("th");
    rowHead.className = "row-number";
    rowHead.scope = "row";
    rowHead.dataset.row = String(rowIndex);
    rowHead.textContent = String(rowIndex + 1);
    rowHead.title = `Select row ${rowIndex + 1}`;
    rowHead.addEventListener("click", () => {
      setListAxisSelection("row", rowIndex, { focus: false });
    });
    tr.appendChild(rowHead);

    columns.forEach((column, colIndex) => {
      const td = document.createElement("td");
      const cell = document.createElement("div");
      cell.className = "sheet-cell";
      cell.contentEditable = "true";
      cell.spellcheck = false;
      cell.dataset.row = String(rowIndex);
      cell.dataset.col = String(colIndex);
      cell.dataset.key = column.key;
      cell.textContent = getListRowValue(event, column.key);

      if (column.key === "calendarName") {
        const calendar = getCalendarById(event.calendarId);
        const hue = calendar && Number.isFinite(calendar.hue) ? calendar.hue : 210;
        cell.classList.add("calendar-name-cell");
        cell.style.setProperty("--calendar-hue", String(hue));
      }

      cell.addEventListener("focus", () => {
        if (!selectedListRange || !cell.classList.contains("selected")) {
          selectListCell(cell, { focus: false });
        } else {
          selectedListCell = { row: rowIndex, col: colIndex };
        }
      });
      cell.addEventListener("click", (e) => {
        if (e.shiftKey && listSelectionAnchor) {
          setListSelection(
            listSelectionAnchor.row,
            listSelectionAnchor.col,
            rowIndex,
            colIndex,
            { focus: true, preventScroll: true }
          );
          return;
        }
        selectListCell(cell);
      });
      cell.addEventListener("mousedown", (e) => {
        if (e.button !== 0) {
          return;
        }
        if (e.shiftKey && listSelectionAnchor) {
          setListSelection(
            listSelectionAnchor.row,
            listSelectionAnchor.col,
            rowIndex,
            colIndex,
            { focus: false }
          );
        } else {
          setListSelection(rowIndex, colIndex, rowIndex, colIndex, { focus: false });
        }
        isPointerSelectingListRange = true;
      });
      cell.addEventListener("mouseenter", () => {
        if (!isPointerSelectingListRange || !listSelectionAnchor) {
          return;
        }
        setListSelection(
          listSelectionAnchor.row,
          listSelectionAnchor.col,
          rowIndex,
          colIndex,
          { focus: false }
        );
      });
      cell.addEventListener("blur", () => {
        const rowEvent = getEventByListRow(rowIndex);
        if (!rowEvent) {
          return;
        }
        applyListCellValue(rowEvent, column.key, cell.textContent);
        saveAppState();
        renderSidebar();
        renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
        renderCalendar();
      });
      cell.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
        }
      });
      cell.addEventListener("dblclick", (e) => {
        e.stopPropagation();
        const sel = window.getSelection();
        if (!sel) {
          return;
        }
        const range = document.createRange();
        range.selectNodeContents(cell);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
      });

      td.appendChild(cell);
      tr.appendChild(td);
    });

    listTableBody.appendChild(tr);
  });

  if (previousSelection) {
    const maxRow = getMaxListRow();
    const maxCol = getMaxListCol();
    setListSelection(
      Math.min(previousSelection.anchorRow, maxRow),
      Math.min(previousSelection.anchorCol, maxCol),
      Math.min(previousSelection.focusRow, maxRow),
      Math.min(previousSelection.focusCol, maxCol),
      { focus: false }
    );
    return;
  }

  if (!selectedListCell) {
    setListSelection(0, 0, 0, 0, { focus: false });
  } else {
    const clamped = clampListCell(selectedListCell.row, selectedListCell.col);
    setListSelection(clamped.row, clamped.col, clamped.row, clamped.col, { focus: false });
  }
}

function applyMatrixPaste(startRow, startCol, matrix) {
  const start = clampListCell(startRow, startCol);
  const maxWidth = matrix.reduce((max, row) => Math.max(max, row.length), 0);
  ensureListColumnCount(start.col + maxWidth);
  const columns = getListColumns();
  matrix.forEach((rowValues, rOffset) => {
    let event = getEventByListRow(start.row + rOffset);
    if (!event) {
      const calendar = getCalendarById(appState.selectedCalendarId) || appState.calendars[0];
      if (!calendar) {
        return;
      }
      const todayKey = formatKeyFromDate(new Date());
      event = {
        id: makeId("event"),
        title: "New Event",
        calendarId: calendar.id,
        startDate: todayKey,
        endDate: todayKey,
        allDay: true
      };
      appState.events.push(event);
    }

    rowValues.forEach((value, cOffset) => {
      const col = start.col + cOffset;
      const column = columns[col];
      if (!column) {
        return;
      }
      applyListCellValue(event, column.key, value);
    });
  });

  saveAppState();
  renderSidebar();
  renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
  renderCalendar();
  renderListView();
  const endRow = start.row + Math.max(0, matrix.length - 1);
  const endCol = start.col + Math.max(0, (matrix[0] || []).length - 1);
  setListSelection(start.row, start.col, endRow, endCol, { focus: false });
}

function createListEvent() {
  const calendar = getCalendarById(appState.selectedCalendarId) || appState.calendars[0];
  if (!calendar) {
    return null;
  }

  const todayKey = formatKeyFromDate(new Date());
  const event = {
    id: makeId("event"),
    title: "New Event",
    calendarId: calendar.id,
    startDate: todayKey,
    endDate: todayKey,
    allDay: true
  };
  appState.events.push(event);
  return event;
}

function addEventFromList() {
  const created = createListEvent();
  if (!created) {
    return;
  }
  saveAppState();
  renderSidebar();
  renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
  renderCalendar();
  renderListView();
  const rowIndex = getVisibleListRows().findIndex((event) => event.id === created.id);
  if (rowIndex >= 0) {
    setListSelection(rowIndex, 0, rowIndex, 0);
  }
}

function addListColumn() {
  const label = prompt("Column name:", "New Column");
  if (!label || !label.trim()) {
    return;
  }
  const clean = label.trim();
  if (!Array.isArray(appState.listColumns)) {
    appState.listColumns = [];
  }
  const key = makeCustomColumnKey(clean);
  appState.listColumns.push({ key, label: clean });
  appState.events.forEach((event) => {
    ensureEventDefaults(event);
    if (!(key in event.customFields)) {
      event.customFields[key] = "";
    }
  });
  saveAppState();
  renderListView();
}

function focusListCell(row, col) {
  setListSelection(row, col, row, col);
}

function syncCalendarScaleControls() {
  if (calendarDayBtn) {
    calendarDayBtn.classList.toggle("active", calendarScale === "day");
  }
  if (calendarWeekBtn) {
    calendarWeekBtn.classList.toggle("active", calendarScale === "week");
  }
  if (calendarMonthBtn) {
    calendarMonthBtn.classList.toggle("active", calendarScale === "month");
  }
}

function setCalendarScale(scale) {
  const next = scale === "day" || scale === "week" ? scale : "month";
  if (calendarScale === next) {
    syncCalendarScaleControls();
    return;
  }
  calendarScale = next;
  monthWheelAccumulator = 0;
  const anchorDate = new Date(currentMonth.getFullYear(), currentMonth.getMonth(), currentMonth.getDate());
  if (calendarScale === "month") {
    currentMonth = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
  } else {
    currentMonth = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), anchorDate.getDate());
  }
  syncCalendarScaleControls();
  if (currentView === "month") {
    renderCalendar();
  }
}

function syncGanttScaleControls() {
  if (ganttDayScaleBtn) {
    ganttDayScaleBtn.classList.toggle("active", ganttScale === "day");
  }
  if (ganttWeekScaleBtn) {
    ganttWeekScaleBtn.classList.toggle("active", ganttScale === "week");
  }
  if (ganttMonthScaleBtn) {
    ganttMonthScaleBtn.classList.toggle("active", ganttScale === "month");
  }
}

function setGanttScale(scale) {
  const next = scale === "week" || scale === "month" ? scale : "day";
  if (ganttScale === next) {
    syncGanttScaleControls();
    return;
  }
  ganttScale = next;
  ganttScrollLeft = null;
  syncGanttScaleControls();
  if (currentView === "gantt") {
    renderCalendar();
  }
}

function setView(view) {
  currentView = view === "list" || view === "gantt" ? view : "month";
  const isList = currentView === "list";
  const isGantt = currentView === "gantt";
  const isCalendar = currentView === "month";
  if (!isGantt && ganttEditState) {
    ganttEditState = null;
    document.removeEventListener("mousemove", handleGanttEditMouseMove);
    document.removeEventListener("mouseup", handleGanttEditMouseUp);
    document.body.classList.remove("gantt-dragging");
  }
  calendarApp.classList.toggle("list-mode", isList);
  monthView.hidden = isList || isGantt;
  listView.hidden = !isList;
  if (ganttView) {
    ganttView.hidden = !isGantt;
  }
  viewMonthBtn.classList.toggle("active", isCalendar);
  viewListBtn.classList.toggle("active", isList);
  if (viewGanttBtn) {
    viewGanttBtn.classList.toggle("active", isGantt);
  }
  if (calendarScaleSwitch) {
    calendarScaleSwitch.hidden = !isCalendar;
  }
  syncCalendarScaleControls();
  syncGanttScaleControls();
  renderCalendar();
}

function openEventContextMenu(eventObj, x, y) {
  eventContextMenu.innerHTML = "";
  eventContextMenu.hidden = false;

  const title = document.createElement("p");
  title.className = "context-title";
  title.textContent = `Move "${eventObj.title}" to:`;
  eventContextMenu.appendChild(title);

  appState.folders.forEach((folder) => {
    const folderLabel = document.createElement("div");
    folderLabel.className = "context-folder";
    folderLabel.textContent = folder.name;
    eventContextMenu.appendChild(folderLabel);

    const group = document.createElement("div");
    group.className = "context-group";

    appState.calendars
      .filter((calendar) => calendar.folderId === folder.id)
      .forEach((calendar) => {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "context-item";
        item.textContent = calendar.name;
        item.addEventListener("click", () => {
          eventObj.calendarId = calendar.id;
          appState.selectedCalendarId = calendar.id;
          saveAppState();
          hideEventContextMenu();
          renderSidebar();
          renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
          renderCalendar();
          if (eventDialog.open && selectedDateKey) {
            renderSelectedDateEvents();
          }
        });
        group.appendChild(item);
      });

    eventContextMenu.appendChild(group);
  });

  const viewportPadding = 8;
  const menuRect = { width: 240, height: eventContextMenu.offsetHeight || 320 };
  const left = Math.min(x, window.innerWidth - menuRect.width - viewportPadding);
  const top = Math.min(y, window.innerHeight - menuRect.height - viewportPadding);
  eventContextMenu.style.left = `${Math.max(viewportPadding, left)}px`;
  eventContextMenu.style.top = `${Math.max(viewportPadding, top)}px`;
}

function hideEventContextMenu() {
  eventContextMenu.hidden = true;
  eventContextMenu.innerHTML = "";
}

function clearDragTargets() {
  calendarGrid.querySelectorAll(".day-cell.drag-target").forEach((cell) => {
    cell.classList.remove("drag-target");
  });
}

function getDateKeyFromPoint(clientX, clientY) {
  const rect = calendarGrid.getBoundingClientRect();
  const cols = Math.max(1, Number(calendarGrid.dataset.cols) || 7);
  const rows = Math.max(1, Number(calendarGrid.dataset.rows) || 6);
  const expectedCount = cols * rows;
  if (
    clientX < rect.left ||
    clientX > rect.right ||
    clientY < rect.top ||
    clientY > rect.bottom ||
    visibleDateKeys.length !== expectedCount
  ) {
    return null;
  }

  const x = clientX - rect.left;
  const y = clientY - rect.top;
  const col = Math.max(0, Math.min(cols - 1, Math.floor((x / rect.width) * cols)));
  const row = Math.max(0, Math.min(rows - 1, Math.floor((y / rect.height) * rows)));
  return visibleDateKeys[row * cols + col];
}

function highlightDateCell(dateKey) {
  clearDragTargets();
  if (!dateKey) {
    return;
  }
  const cell = calendarGrid.querySelector(`.day-cell[data-date="${dateKey}"]`);
  if (cell) {
    cell.classList.add("drag-target");
  }
}

function startMoveEvent(eventObj, pointerDateKey, options = {}) {
  const requestedSelectedIds = Array.isArray(options.selectedEventIds) && options.selectedEventIds.length
    ? options.selectedEventIds
    : [eventObj.id];
  const selectedIds = Array.from(new Set(
    requestedSelectedIds.filter((id) => appState.events.some((event) => event.id === id))
  ));
  if (!selectedIds.includes(eventObj.id)) {
    selectedIds.push(eventObj.id);
  }
  const eventSnapshots = selectedIds
    .map((eventId) => {
      const event = appState.events.find((entry) => entry.id === eventId);
      if (!event) {
        return null;
      }
      return {
        id: event.id,
        startDate: event.startDate,
        endDate: event.endDate
      };
    })
    .filter(Boolean);
  const anchorSnapshot = eventSnapshots.find((snapshot) => snapshot.id === eventObj.id) || {
    id: eventObj.id,
    startDate: eventObj.startDate,
    endDate: eventObj.endDate
  };
  dragMoveState = {
    eventId: eventObj.id,
    selectedEventIds: eventSnapshots.map((snapshot) => snapshot.id),
    eventSnapshots,
    offsetDays: diffDays(anchorSnapshot.startDate, pointerDateKey || anchorSnapshot.startDate),
    durationDays: diffDays(anchorSnapshot.startDate, anchorSnapshot.endDate),
    duplicateOnDrop: Boolean(options.duplicateOnDrop)
  };
  document.body.classList.add("event-dragging");
  document.addEventListener("mousemove", handleMoveEventMouseMove);
  document.addEventListener("mouseup", handleMoveEventMouseUp);
}

function handleMoveEventMouseMove(e) {
  if (!dragMoveState) {
    return;
  }

  dragMoveState.duplicateOnDrop = Boolean(e.altKey);
  const dateKey = getDateKeyFromPoint(e.clientX, e.clientY);
  highlightDateCell(dateKey);
}

function handleMoveEventMouseUp(e) {
  if (!dragMoveState) {
    return;
  }

  const pointerDateKey = getDateKeyFromPoint(e.clientX, e.clientY);
  const anchorSnapshot = Array.isArray(dragMoveState.eventSnapshots)
    ? dragMoveState.eventSnapshots.find((snapshot) => snapshot.id === dragMoveState.eventId)
    : null;
  if (anchorSnapshot && pointerDateKey) {
    const nextStart = addDaysToKey(pointerDateKey, -dragMoveState.offsetDays);
    const dayOffset = diffDays(anchorSnapshot.startDate, nextStart);
    const shouldDuplicate = dragMoveState.duplicateOnDrop || Boolean(e.altKey);
    const hasDateChange = dayOffset !== 0;
    const snapshots = Array.isArray(dragMoveState.eventSnapshots) && dragMoveState.eventSnapshots.length
      ? dragMoveState.eventSnapshots
      : [{
          id: dragMoveState.eventId,
          startDate: anchorSnapshot.startDate,
          endDate: addDaysToKey(anchorSnapshot.startDate, dragMoveState.durationDays)
        }];

    if (shouldDuplicate && hasDateChange) {
      const duplicateIds = [];
      snapshots.forEach((snapshot) => {
        const source = appState.events.find((entry) => entry.id === snapshot.id);
        if (!source) {
          return;
        }
        const duplicateEvent = {
          id: makeId("event"),
          title: source.title,
          calendarId: source.calendarId,
          startDate: addDaysToKey(snapshot.startDate, dayOffset),
          endDate: addDaysToKey(snapshot.endDate, dayOffset),
          allDay: Boolean(source.allDay),
          customFields: { ...(source.customFields || {}) }
        };
        appState.events.push(duplicateEvent);
        duplicateIds.push(duplicateEvent.id);
      });
      if (duplicateIds.length) {
        selectCalendarEvents(duplicateIds);
        saveAppState();
        renderCalendar();
        if (eventDialog.open && selectedDateKey) {
          renderSelectedDateEvents();
        }
      }
    } else if (hasDateChange) {
      const movedIds = [];
      snapshots.forEach((snapshot) => {
        const source = appState.events.find((entry) => entry.id === snapshot.id);
        if (!source) {
          return;
        }
        source.startDate = addDaysToKey(snapshot.startDate, dayOffset);
        source.endDate = addDaysToKey(snapshot.endDate, dayOffset);
        movedIds.push(source.id);
      });
      if (movedIds.length) {
        selectCalendarEvents(movedIds);
        saveAppState();
        renderCalendar();
        if (eventDialog.open && selectedDateKey) {
          renderSelectedDateEvents();
        }
      }
    }
  }

  dragMoveState = null;
  document.body.classList.remove("event-dragging");
  clearDragTargets();
  document.removeEventListener("mousemove", handleMoveEventMouseMove);
  document.removeEventListener("mouseup", handleMoveEventMouseUp);
}

function startResizeEvent(eventObj, side) {
  resizeState = {
    eventId: eventObj.id,
    side,
    originalStartDate: eventObj.startDate,
    originalEndDate: eventObj.endDate,
    lastDateKey: null
  };
  document.addEventListener("mousemove", handleResizeEventMouseMove);
  document.addEventListener("mouseup", handleResizeEventMouseUp);
}

function handleResizeEventMouseMove(e) {
  if (!resizeState) {
    return;
  }
  const dateKey = getDateKeyFromPoint(e.clientX, e.clientY);
  if (!dateKey || dateKey === resizeState.lastDateKey) {
    return;
  }

  const eventObj = appState.events.find((entry) => entry.id === resizeState.eventId);
  if (!eventObj) {
    return;
  }

  resizeState.lastDateKey = dateKey;

  if (resizeState.side === "start") {
    eventObj.startDate = dateKey <= eventObj.endDate ? dateKey : eventObj.endDate;
  } else {
    eventObj.endDate = dateKey >= eventObj.startDate ? dateKey : eventObj.startDate;
  }

  renderCalendar();
  if (eventDialog.open && selectedDateKey) {
    renderSelectedDateEvents();
  }
}

function handleResizeEventMouseUp(e) {
  if (!resizeState) {
    return;
  }

  const eventObj = appState.events.find((entry) => entry.id === resizeState.eventId);
  const dateKey = getDateKeyFromPoint(e.clientX, e.clientY);
  if (eventObj && dateKey) {
    if (resizeState.side === "start") {
      eventObj.startDate = dateKey <= eventObj.endDate ? dateKey : eventObj.endDate;
    } else {
      eventObj.endDate = dateKey >= eventObj.startDate ? dateKey : eventObj.startDate;
    }
    saveAppState();
    renderCalendar();
    if (eventDialog.open && selectedDateKey) {
      renderSelectedDateEvents();
    }
  } else if (eventObj) {
    eventObj.startDate = resizeState.originalStartDate;
    eventObj.endDate = resizeState.originalEndDate;
    renderCalendar();
    if (eventDialog.open && selectedDateKey) {
      renderSelectedDateEvents();
    }
  }

  resizeState = null;
  clearDragTargets();
  document.removeEventListener("mousemove", handleResizeEventMouseMove);
  document.removeEventListener("mouseup", handleResizeEventMouseUp);
}

function getGanttDateKeyFromClientX(clientX, options = {}) {
  if (!ganttInteractionMeta || !ganttInteractionMeta.body) {
    return null;
  }
  const {
    body,
    unitWidth,
    unitCount,
    unitStartDates,
    timelineWidth,
    isWeekScale,
    isMonthScale
  } = ganttInteractionMeta;
  const forEnd = Boolean(options.forEnd);
  const rect = body.getBoundingClientRect();
  const relativeX = clientX - rect.left + body.scrollLeft - GANTT_LABEL_WIDTH;
  if (!Number.isFinite(relativeX)) {
    return null;
  }
  const clampedX = Math.max(0, Math.min(timelineWidth - 1, relativeX));
  const unitIndex = Math.max(0, Math.min(unitCount - 1, Math.floor(clampedX / unitWidth)));
  const startDate = unitStartDates[unitIndex];
  if (!startDate) {
    return null;
  }
  if (isMonthScale) {
    const monthStart = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
    const monthEnd = new Date(startDate.getFullYear(), startDate.getMonth() + 1, 0);
    return formatKeyFromDate(forEnd ? monthEnd : monthStart);
  }
  if (isWeekScale && forEnd) {
    return formatKeyFromDate(addDays(startDate, 6));
  }
  return formatKeyFromDate(startDate);
}

function getGanttCalendarIdFromPoint(clientX, clientY) {
  if (!ganttInteractionMeta || !ganttInteractionMeta.body) {
    return null;
  }
  const target = document.elementFromPoint(clientX, clientY);
  if (!target) {
    return null;
  }
  const row = target.closest(".gantt-row[data-calendar-id]");
  if (!row || !ganttInteractionMeta.body.contains(row)) {
    return null;
  }
  return row.dataset.calendarId || null;
}

function startGanttMoveEvent(eventObj, mouseEvent) {
  const pointerDateKey = getGanttDateKeyFromClientX(mouseEvent.clientX, { forEnd: false }) || eventObj.startDate;
  ganttEditState = {
    mode: "move",
    eventId: eventObj.id,
    originalStartDate: eventObj.startDate,
    originalEndDate: eventObj.endDate,
    originalCalendarId: eventObj.calendarId,
    offsetDays: diffDays(eventObj.startDate, pointerDateKey),
    durationDays: diffDays(eventObj.startDate, eventObj.endDate),
    duplicateOnDrop: Boolean(mouseEvent.altKey),
    lastPointerDateKey: null,
    lastCalendarId: eventObj.calendarId,
    changed: false
  };
  document.body.classList.add("gantt-dragging");
  document.addEventListener("mousemove", handleGanttEditMouseMove);
  document.addEventListener("mouseup", handleGanttEditMouseUp);
}

function startGanttResizeEvent(eventObj, side) {
  ganttEditState = {
    mode: "resize",
    eventId: eventObj.id,
    side,
    originalStartDate: eventObj.startDate,
    originalEndDate: eventObj.endDate,
    originalCalendarId: eventObj.calendarId,
    lastDateKey: null,
    changed: false
  };
  document.addEventListener("mousemove", handleGanttEditMouseMove);
  document.addEventListener("mouseup", handleGanttEditMouseUp);
}

function applyGanttMoveFromPointer(clientX, clientY, options = {}) {
  if (!ganttEditState || ganttEditState.mode !== "move") {
    return false;
  }
  const eventObj = appState.events.find((entry) => entry.id === ganttEditState.eventId);
  if (!eventObj) {
    return false;
  }

  const pointerDateKey = getGanttDateKeyFromClientX(clientX, { forEnd: false });
  if (!pointerDateKey) {
    return false;
  }
  const targetCalendarId = getGanttCalendarIdFromPoint(clientX, clientY) || eventObj.calendarId;
  if (
    pointerDateKey === ganttEditState.lastPointerDateKey &&
    targetCalendarId === ganttEditState.lastCalendarId
  ) {
    return false;
  }

  const nextStart = addDaysToKey(pointerDateKey, -ganttEditState.offsetDays);
  const nextEnd = addDaysToKey(nextStart, ganttEditState.durationDays);
  const changed = (
    nextStart !== eventObj.startDate ||
    nextEnd !== eventObj.endDate ||
    targetCalendarId !== eventObj.calendarId
  );
  eventObj.startDate = nextStart;
  eventObj.endDate = nextEnd;
  eventObj.calendarId = targetCalendarId;
  ganttEditState.lastPointerDateKey = pointerDateKey;
  ganttEditState.lastCalendarId = targetCalendarId;
  if (changed) {
    ganttEditState.changed = true;
    if (!options.commit) {
      renderCalendar();
    }
  }
  return changed;
}

function applyGanttResizeFromPointer(clientX, options = {}) {
  if (!ganttEditState || ganttEditState.mode !== "resize") {
    return false;
  }
  const eventObj = appState.events.find((entry) => entry.id === ganttEditState.eventId);
  if (!eventObj) {
    return false;
  }
  const forEnd = ganttEditState.side === "end";
  const dateKey = getGanttDateKeyFromClientX(clientX, { forEnd });
  if (!dateKey || dateKey === ganttEditState.lastDateKey) {
    return false;
  }
  ganttEditState.lastDateKey = dateKey;

  const prevStart = eventObj.startDate;
  const prevEnd = eventObj.endDate;
  if (ganttEditState.side === "start") {
    eventObj.startDate = dateKey <= eventObj.endDate ? dateKey : eventObj.endDate;
  } else {
    eventObj.endDate = dateKey >= eventObj.startDate ? dateKey : eventObj.startDate;
  }
  const changed = eventObj.startDate !== prevStart || eventObj.endDate !== prevEnd;
  if (changed) {
    ganttEditState.changed = true;
    if (!options.commit) {
      renderCalendar();
    }
  }
  return changed;
}

function handleGanttEditMouseMove(e) {
  if (!ganttEditState || currentView !== "gantt") {
    return;
  }
  e.preventDefault();
  if (ganttEditState.mode === "move") {
    ganttEditState.duplicateOnDrop = Boolean(e.altKey);
    applyGanttMoveFromPointer(e.clientX, e.clientY, { commit: false });
    return;
  }
  applyGanttResizeFromPointer(e.clientX, { commit: false });
}

function handleGanttEditMouseUp(e) {
  if (!ganttEditState) {
    return;
  }
  const wasMove = ganttEditState.mode === "move";
  const eventObj = appState.events.find((entry) => entry.id === ganttEditState.eventId);
  if (eventObj && currentView === "gantt") {
    if (wasMove) {
      applyGanttMoveFromPointer(e.clientX, e.clientY, { commit: true });
    } else {
      applyGanttResizeFromPointer(e.clientX, { commit: true });
    }
  }

  if (eventObj) {
    const finalChanged = (
      eventObj.startDate !== ganttEditState.originalStartDate ||
      eventObj.endDate !== ganttEditState.originalEndDate ||
      eventObj.calendarId !== ganttEditState.originalCalendarId
    );
    const shouldDuplicate = wasMove && (ganttEditState.duplicateOnDrop || Boolean(e.altKey));
    let didPersist = false;

    if (shouldDuplicate && finalChanged) {
      const duplicateEvent = {
        id: makeId("event"),
        title: eventObj.title,
        calendarId: eventObj.calendarId,
        startDate: eventObj.startDate,
        endDate: eventObj.endDate,
        allDay: Boolean(eventObj.allDay),
        customFields: { ...(eventObj.customFields || {}) }
      };
      appState.events.push(duplicateEvent);
      selectOnlyCalendarEvent(duplicateEvent.id);
      eventObj.startDate = ganttEditState.originalStartDate;
      eventObj.endDate = ganttEditState.originalEndDate;
      eventObj.calendarId = ganttEditState.originalCalendarId;
      didPersist = true;
    } else if (finalChanged) {
      selectOnlyCalendarEvent(eventObj.id);
      didPersist = true;
    } else {
      eventObj.startDate = ganttEditState.originalStartDate;
      eventObj.endDate = ganttEditState.originalEndDate;
      eventObj.calendarId = ganttEditState.originalCalendarId;
    }

    if (didPersist) {
      saveAppState();
      renderSidebar();
      renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
      if (eventDialog.open && selectedDateKey) {
        renderSelectedDateEvents();
      }
    }
    renderCalendar();
  }

  ganttEditState = null;
  document.body.classList.remove("gantt-dragging");
  document.removeEventListener("mousemove", handleGanttEditMouseMove);
  document.removeEventListener("mouseup", handleGanttEditMouseUp);
}

function getGridSegments(visibleDates, columns, rows) {
  if (!visibleDates.length || columns <= 0 || rows <= 0) {
    return [];
  }
  const visibleCalendarIds = getVisibleCalendarIds();
  const rangeStart = visibleDates[0];
  const rangeEnd = visibleDates[visibleDates.length - 1];
  const rowSegments = Array.from({ length: rows }, () => ({ lanes: 1, segments: [] }));

  appState.events
    .filter((event) => visibleCalendarIds.has(event.calendarId) && event.endDate >= rangeStart && event.startDate <= rangeEnd)
    .forEach((event) => {
      const clippedStart = event.startDate < rangeStart ? rangeStart : event.startDate;
      const clippedEnd = event.endDate > rangeEnd ? rangeEnd : event.endDate;

      for (let row = 0; row < rows; row += 1) {
        const rowStart = visibleDates[row * columns];
        const rowEnd = visibleDates[row * columns + (columns - 1)];
        if (!rowStart || !rowEnd || clippedEnd < rowStart || clippedStart > rowEnd) {
          continue;
        }

        const segmentStart = clippedStart < rowStart ? rowStart : clippedStart;
        const segmentEnd = clippedEnd > rowEnd ? rowEnd : clippedEnd;
        const startCol = diffDays(rowStart, segmentStart);
        const endCol = diffDays(rowStart, segmentEnd);

        rowSegments[row].segments.push({
          eventId: event.id,
          title: event.title,
          calendarId: event.calendarId,
          startCol,
          endCol,
          span: endCol - startCol + 1,
          showsStart: segmentStart === event.startDate,
          showsEnd: segmentEnd === event.endDate,
          pointerDate: segmentStart
        });
      }
    });

  rowSegments.forEach((rowData) => {
    rowData.segments.sort((a, b) => {
      if (a.startCol !== b.startCol) {
        return a.startCol - b.startCol;
      }
      return b.span - a.span;
    });

    const laneEnds = [];
    rowData.segments = rowData.segments.map((segment) => {
      let lane = 0;
      while (lane < laneEnds.length && segment.startCol <= laneEnds[lane]) {
        lane += 1;
      }
      laneEnds[lane] = segment.endCol;
      return { ...segment, lane };
    });
    rowData.lanes = Math.max(1, laneEnds.length);
  });

  return rowSegments;
}

function renderSpanningEvents(visibleDates, columns, rows) {
  eventLayer.innerHTML = "";
  syncCalendarEventSelectionState();
  const rowSegments = getGridSegments(visibleDates, columns, rows);
  const gridRect = calendarGrid.getBoundingClientRect();
  const rowHeight = rows ? (gridRect.height / rows) : gridRect.height;
  const barHeight = 17;
  const laneGap = 18;
  const topOffset = 24;

  rowSegments.forEach((rowData, rowIndex) => {
    rowData.segments.forEach((segment) => {
      const eventObj = appState.events.find((entry) => entry.id === segment.eventId);
      const calendar = eventObj ? getCalendarById(eventObj.calendarId) : null;
      if (!eventObj || !calendar) {
        return;
      }

      const bar = document.createElement("div");
      bar.className = "event-chip";
      bar.dataset.eventId = eventObj.id;
      if (selectedCalendarEventIds.has(eventObj.id)) {
        bar.classList.add("is-selected");
      }
      bar.style.setProperty("--event-hue", String(calendar.hue));
      bar.style.left = `${(segment.startCol / columns) * 100}%`;
      bar.style.width = `${(segment.span / columns) * 100}%`;
      bar.style.top = `${rowIndex * rowHeight + topOffset + segment.lane * laneGap}px`;
      bar.style.height = `${barHeight}px`;
      bar.title = `${eventObj.title} (${calendar.name})`;

      const leftHandle = document.createElement("span");
      leftHandle.className = `event-handle ${segment.showsStart ? "" : "hidden"}`;
      leftHandle.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        hideEventContextMenu();
        startResizeEvent(eventObj, "start");
      });

      const title = document.createElement("span");
      title.className = "event-chip-title";
      title.textContent = eventObj.title;

      const rightHandle = document.createElement("span");
      rightHandle.className = `event-handle ${segment.showsEnd ? "" : "hidden"}`;
      rightHandle.addEventListener("mousedown", (e) => {
        e.preventDefault();
        e.stopPropagation();
        hideEventContextMenu();
        startResizeEvent(eventObj, "end");
      });

      bar.addEventListener("mousedown", (e) => {
        if (e.button !== 0) {
          return;
        }
        if (e.target.classList.contains("event-handle")) {
          return;
        }
        if (e.detail > 1) {
          return;
        }
        e.preventDefault();
        hideEventContextMenu();
        if (
          e.shiftKey &&
          selectedCalendarEventIds.size > 1 &&
          selectedCalendarEventIds.has(eventObj.id)
        ) {
          syncRenderedCalendarEventSelection();
          startMoveEvent(
            eventObj,
            getDateKeyFromPoint(e.clientX, e.clientY) || segment.pointerDate,
            {
              duplicateOnDrop: Boolean(e.altKey),
              selectedEventIds: Array.from(selectedCalendarEventIds)
            }
          );
          return;
        }
        if (e.shiftKey) {
          toggleCalendarEventSelection(eventObj.id);
          syncRenderedCalendarEventSelection();
          return;
        }
        selectOnlyCalendarEvent(eventObj.id);
        syncRenderedCalendarEventSelection();
        startMoveEvent(
          eventObj,
          getDateKeyFromPoint(e.clientX, e.clientY) || segment.pointerDate,
          {
            duplicateOnDrop: Boolean(e.altKey),
            selectedEventIds: [eventObj.id]
          }
        );
      });

      bar.addEventListener("dblclick", (e) => {
        if (e.button !== 0) {
          return;
        }
        if (e.target.classList.contains("event-handle")) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        hideEventContextMenu();
        selectOnlyCalendarEvent(eventObj.id);
        syncRenderedCalendarEventSelection();
        renameEventTitle(eventObj);
      });

      bar.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
        selectOnlyCalendarEvent(eventObj.id);
        syncRenderedCalendarEventSelection();
        openEventContextMenu(eventObj, e.clientX, e.clientY);
      });

      bar.append(leftHandle, title, rightHandle);
      eventLayer.appendChild(bar);
    });
  });
}

function renderSelectedDateEvents() {
  selectedDateEvents.innerHTML = "";
  const dayEvents = appState.events
    .filter((event) => isDateInRange(selectedDateKey, event.startDate, event.endDate))
    .sort((a, b) => a.title.localeCompare(b.title));

  if (dayEvents.length === 0) {
    const item = document.createElement("li");
    item.textContent = "No events yet";
    selectedDateEvents.appendChild(item);
    return;
  }

  dayEvents.forEach((eventObj) => {
    const item = document.createElement("li");

    const textWrap = document.createElement("div");
    const text = document.createElement("div");
    text.textContent = eventObj.title;

    const calendar = getCalendarById(eventObj.calendarId);
    const meta = document.createElement("div");
    meta.className = "event-meta";
    meta.textContent = calendar
      ? `${calendar.name} (${eventObj.startDate} to ${eventObj.endDate})`
      : `${eventObj.startDate} to ${eventObj.endDate}`;

    textWrap.append(text, meta);

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "delete-event";
    removeBtn.textContent = "Delete";
    removeBtn.addEventListener("click", () => {
      appState.events = appState.events.filter((entry) => entry.id !== eventObj.id);
      saveAppState();
      renderCalendar();
      renderSelectedDateEvents();
    });

    item.append(textWrap, removeBtn);
    selectedDateEvents.appendChild(item);
  });
}

function renderGanttView() {
  if (!ganttShell) {
    return;
  }
  ganttInteractionMeta = null;

  const ganttYear = currentMonth.getFullYear();
  const baseStartDate = new Date(ganttYear - 1, 12 - GANTT_PREVIOUS_YEAR_MONTHS, 1);
  const baseEndDate = new Date(ganttYear + 1, GANTT_NEXT_YEAR_MONTHS, 0);
  const isWeekScale = ganttScale === "week";
  const isMonthScale = ganttScale === "month";
  const currentMonthDate = new Date(ganttYear, currentMonth.getMonth(), 1);
  const unitWidth = isMonthScale ? GANTT_MONTH_WIDTH : (isWeekScale ? GANTT_WEEK_WIDTH : GANTT_DAY_WIDTH);
  const timelineStartDate = isMonthScale
    ? new Date(baseStartDate.getFullYear(), baseStartDate.getMonth(), 1)
    : (isWeekScale ? startOfWeekMonday(baseStartDate) : baseStartDate);
  const timelineEndDate = isMonthScale
    ? new Date(baseEndDate.getFullYear(), baseEndDate.getMonth(), 1)
    : (isWeekScale ? endOfWeekSunday(baseEndDate) : baseEndDate);
  const timelineStart = formatKeyFromDate(timelineStartDate);
  const timelineEnd = formatKeyFromDate(isMonthScale ? baseEndDate : timelineEndDate);
  const unitCount = isMonthScale
    ? diffMonths(timelineStartDate, timelineEndDate) + 1
    : Math.floor(diffDays(timelineStart, timelineEnd) / (isWeekScale ? 7 : 1)) + 1;
  const timelineWidth = unitCount * unitWidth;
  const startMonthOffset = isMonthScale
    ? Math.max(0, diffMonths(timelineStartDate, currentMonthDate))
    : Math.max(0, Math.floor(diffDays(timelineStart, formatKeyFromDate(currentMonthDate)) / (isWeekScale ? 7 : 1)));
  const defaultScrollLeft = startMonthOffset * unitWidth;
  const visibleCalendarIds = getVisibleCalendarIds();

  const compareText = (a, b) => a.localeCompare(b, undefined, { sensitivity: "base" });
  const folderOrder = new Map(appState.folders.map((folder, index) => [folder.id, index]));
  const calendarOrder = new Map(appState.calendars.map((calendar, index) => [calendar.id, index]));
  const eventRows = appState.events
    .filter((event) => (
      visibleCalendarIds.has(event.calendarId) &&
      event.endDate >= timelineStart &&
      event.startDate <= timelineEnd
    ))
    .map((event) => {
      const calendar = getCalendarById(event.calendarId);
      const folder = calendar ? getFolderById(calendar.folderId) : null;
      return {
        type: "event",
        event,
        calendar,
        projectId: folder ? folder.id : "",
        calendarId: calendar ? calendar.id : event.calendarId,
        projectName: folder ? folder.name : "Project",
        calendarName: calendar ? calendar.name : "Calendar",
        calendarHue: calendar && Number.isFinite(calendar.hue) ? calendar.hue : 210
      };
    })
    .sort((a, b) => {
      const projectOrderA = folderOrder.has(a.projectId) ? folderOrder.get(a.projectId) : Number.MAX_SAFE_INTEGER;
      const projectOrderB = folderOrder.has(b.projectId) ? folderOrder.get(b.projectId) : Number.MAX_SAFE_INTEGER;
      if (projectOrderA !== projectOrderB) {
        return projectOrderA - projectOrderB;
      }
      const calendarOrderA = calendarOrder.has(a.calendarId) ? calendarOrder.get(a.calendarId) : Number.MAX_SAFE_INTEGER;
      const calendarOrderB = calendarOrder.has(b.calendarId) ? calendarOrder.get(b.calendarId) : Number.MAX_SAFE_INTEGER;
      if (calendarOrderA !== calendarOrderB) {
        return calendarOrderA - calendarOrderB;
      }
      if (a.event.startDate !== b.event.startDate) {
        return a.event.startDate.localeCompare(b.event.startDate);
      }
      if (a.event.endDate !== b.event.endDate) {
        return a.event.endDate.localeCompare(b.event.endDate);
      }
      const projectCompare = compareText(a.projectName, b.projectName);
      if (projectCompare) {
        return projectCompare;
      }
      const calendarCompare = compareText(a.calendarName, b.calendarName);
      if (calendarCompare) {
        return calendarCompare;
      }
      return compareText(a.event.title, b.event.title);
    });

  const projectRanges = new Map();
  const calendarRanges = new Map();
  eventRows.forEach((row) => {
    const updateRange = (map, key, startDate, endDate) => {
      if (!key) {
        return;
      }
      const current = map.get(key);
      if (!current) {
        map.set(key, { startDate, endDate });
        return;
      }
      if (startDate < current.startDate) {
        current.startDate = startDate;
      }
      if (endDate > current.endDate) {
        current.endDate = endDate;
      }
    };
    updateRange(projectRanges, row.projectId, row.event.startDate, row.event.endDate);
    updateRange(calendarRanges, row.calendarId, row.event.startDate, row.event.endDate);
  });

  const renderRows = [];
  let lastProjectId = "";
  let lastCalendarId = "";
  eventRows.forEach((row) => {
    if (row.projectId !== lastProjectId) {
      const projectRange = projectRanges.get(row.projectId);
      renderRows.push({
        type: "project",
        projectId: row.projectId,
        projectName: row.projectName,
        rangeStart: projectRange ? projectRange.startDate : "",
        rangeEnd: projectRange ? projectRange.endDate : ""
      });
      lastProjectId = row.projectId;
      lastCalendarId = "";
    }
    if (collapsedGanttProjectIds.has(row.projectId)) {
      return;
    }
    if (row.calendarId !== lastCalendarId) {
      const calendarRange = calendarRanges.get(row.calendarId);
      renderRows.push({
        type: "calendar",
        projectId: row.projectId,
        calendarId: row.calendarId,
        projectName: row.projectName,
        calendarName: row.calendarName,
        calendarHue: row.calendarHue,
        rangeStart: calendarRange ? calendarRange.startDate : "",
        rangeEnd: calendarRange ? calendarRange.endDate : ""
      });
      lastCalendarId = row.calendarId;
    }
    if (collapsedGanttCalendarIds.has(row.calendarId)) {
      return;
    }
    renderRows.push(row);
  });

  ganttShell.innerHTML = "";

  if (!eventRows.length) {
    const empty = document.createElement("p");
    empty.className = "gantt-empty";
    empty.textContent = "No visible events in this range.";
    ganttShell.appendChild(empty);
    return;
  }

  const header = document.createElement("div");
  header.className = "gantt-header";
  header.style.gridTemplateColumns = `${GANTT_LABEL_WIDTH}px minmax(0, 1fr)`;
  header.style.overflow = "hidden";

  const leftHead = document.createElement("div");
  leftHead.className = "gantt-head-label";
  leftHead.textContent = "Event";

  const timeHead = document.createElement("div");
  timeHead.className = "gantt-head-time";
  timeHead.style.width = `${timelineWidth}px`;
  timeHead.style.transform = "translateX(0px)";

  const monthRow = document.createElement("div");
  monthRow.className = "gantt-month-row";
  monthRow.style.gridTemplateColumns = `repeat(${unitCount}, ${unitWidth}px)`;

  const dayRow = document.createElement("div");
  dayRow.className = "gantt-day-row";
  dayRow.style.gridTemplateColumns = `repeat(${unitCount}, ${unitWidth}px)`;

  const unitStartDates = Array.from({ length: unitCount }, (_, index) => (
    isMonthScale ? addMonths(timelineStartDate, index) : addDays(timelineStartDate, index * (isWeekScale ? 7 : 1))
  ));

  let groupStart = 0;
  for (let i = 1; i <= unitStartDates.length; i += 1) {
    const prevDate = unitStartDates[i - 1];
    const prevKey = isMonthScale ? `${prevDate.getFullYear()}` : `${prevDate.getFullYear()}-${prevDate.getMonth()}`;
    const currDate = unitStartDates[i];
    const currKey = currDate
      ? (isMonthScale ? `${currDate.getFullYear()}` : `${currDate.getFullYear()}-${currDate.getMonth()}`)
      : "";
    if (i < unitStartDates.length && currKey === prevKey) {
      continue;
    }
    const span = i - groupStart;
    const monthCell = document.createElement("div");
    monthCell.className = "gantt-month-head";
    monthCell.style.gridColumn = `${groupStart + 1} / span ${span}`;
    monthCell.textContent = isMonthScale
      ? String(prevDate.getFullYear())
      : prevDate.toLocaleDateString(undefined, { month: "long", year: "numeric" });
    monthRow.appendChild(monthCell);
    groupStart = i;
  }

  unitStartDates.forEach((date) => {
    const cell = document.createElement("div");
    cell.className = "gantt-day-head";
    const weekday = document.createElement("span");
    weekday.className = "gantt-day-weekday";
    const dayNum = document.createElement("span");
    dayNum.className = "gantt-day-num";

    if (isWeekScale) {
      const weekEnd = addDays(date, 6);
      cell.classList.add("week-scale");
      cell.title = `${date.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })} to ${weekEnd.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" })}`;
      dayNum.textContent = formatGanttWeekRange(date, weekEnd);
      cell.append(dayNum);
    } else if (isMonthScale) {
      cell.classList.add("month-scale");
      cell.title = date.toLocaleDateString(undefined, { month: "long", year: "numeric" });
      dayNum.textContent = date.toLocaleDateString(undefined, { month: "short" });
      cell.append(dayNum);
    } else {
      cell.title = date.toLocaleDateString(undefined, { month: "long", day: "numeric", year: "numeric" });
      weekday.textContent = date.toLocaleDateString(undefined, { weekday: "short" });
      dayNum.textContent = String(date.getDate());
      cell.append(weekday, dayNum);
    }

    dayRow.appendChild(cell);
  });

  timeHead.append(monthRow, dayRow);

  header.append(leftHead, timeHead);
  ganttShell.appendChild(header);

  const body = document.createElement("div");
  body.className = "gantt-body";
  ganttInteractionMeta = {
    body,
    unitWidth,
    unitCount,
    unitStartDates,
    timelineWidth,
    isWeekScale,
    isMonthScale
  };
  body.addEventListener("scroll", () => {
    ganttScrollLeft = body.scrollLeft;
    timeHead.style.transform = `translateX(${-body.scrollLeft}px)`;
  }, { passive: true });

  renderRows.forEach((row) => {
    const rowEl = document.createElement("div");
    rowEl.className = "gantt-row";
    rowEl.dataset.rowType = row.type;
    rowEl.style.gridTemplateColumns = `${GANTT_LABEL_WIDTH}px ${timelineWidth}px`;
    rowEl.style.width = `${GANTT_LABEL_WIDTH + timelineWidth}px`;

    const label = document.createElement("div");
    label.className = "gantt-row-label";

    const lane = document.createElement("div");
    lane.className = "gantt-row-lane";
    lane.style.width = `${timelineWidth}px`;
    lane.style.backgroundImage =
      `repeating-linear-gradient(to right, transparent 0, transparent ${unitWidth - 1}px, #e5e7eb ${unitWidth - 1}px, #e5e7eb ${unitWidth}px)`;

    const buildRangeBar = (startDate, endDate, color, labelText) => {
      if (!startDate || !endDate) {
        return null;
      }
      const barStart = startDate < timelineStart ? timelineStart : startDate;
      const barEnd = endDate > timelineEnd ? timelineEnd : endDate;
      if (barEnd < barStart) {
        return null;
      }
      let startOffset = 0;
      let spanUnits = 1;
      if (isMonthScale) {
        const startMonthDate = new Date(dateFromKey(barStart).getFullYear(), dateFromKey(barStart).getMonth(), 1);
        const endMonthDate = new Date(dateFromKey(barEnd).getFullYear(), dateFromKey(barEnd).getMonth(), 1);
        startOffset = Math.max(0, diffMonths(timelineStartDate, startMonthDate));
        const endOffset = Math.max(startOffset, diffMonths(timelineStartDate, endMonthDate));
        spanUnits = Math.max(1, endOffset - startOffset + 1);
      } else if (isWeekScale) {
        startOffset = Math.max(0, Math.floor(diffDays(timelineStart, barStart) / 7));
        const endOffset = Math.max(startOffset, Math.floor(diffDays(timelineStart, barEnd) / 7));
        spanUnits = Math.max(1, endOffset - startOffset + 1);
      } else {
        startOffset = Math.max(0, diffDays(timelineStart, barStart));
        spanUnits = Math.max(1, diffDays(barStart, barEnd) + 1);
      }
      const bar = document.createElement("div");
      bar.className = "gantt-bar gantt-group-bar";
      bar.style.left = `${startOffset * unitWidth}px`;
      bar.style.width = `${spanUnits * unitWidth}px`;
      bar.style.background = color;
      bar.title = `${labelText} (${startDate} to ${endDate})`;
      bar.textContent = labelText;
      return bar;
    };

    if (row.type === "project") {
      rowEl.classList.add("gantt-group-row", "gantt-group-project");
      label.classList.add("gantt-row-label-group", "gantt-row-label-project");
      lane.classList.add("gantt-row-lane-group");

      const title = document.createElement("div");
      title.className = "gantt-row-title gantt-row-group-title";
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "gantt-group-toggle";
      const projectCollapsed = collapsedGanttProjectIds.has(row.projectId);
      toggle.textContent = projectCollapsed ? "▸" : "▾";
      toggle.title = projectCollapsed ? "Expand project" : "Collapse project";
      toggle.addEventListener("click", (e) => {
        e.stopPropagation();
        if (collapsedGanttProjectIds.has(row.projectId)) {
          collapsedGanttProjectIds.delete(row.projectId);
        } else {
          collapsedGanttProjectIds.add(row.projectId);
        }
        renderCalendar();
      });
      const text = document.createElement("span");
      text.textContent = row.projectName;
      title.append(toggle, text);
      label.append(title);
      if (projectCollapsed) {
        const bar = buildRangeBar(row.rangeStart, row.rangeEnd, "#475569", row.projectName);
        if (bar) {
          lane.appendChild(bar);
        }
      }
    } else if (row.type === "calendar") {
      rowEl.dataset.calendarId = row.calendarId;
      lane.dataset.calendarId = row.calendarId;
      rowEl.classList.add("gantt-group-row", "gantt-group-calendar");
      label.classList.add("gantt-row-label-group", "gantt-row-label-calendar");
      lane.classList.add("gantt-row-lane-group");

      const title = document.createElement("div");
      title.className = "gantt-row-title gantt-row-group-title gantt-row-calendar-title";
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = "gantt-group-toggle";
      const calendarCollapsed = collapsedGanttCalendarIds.has(row.calendarId);
      toggle.textContent = calendarCollapsed ? "▸" : "▾";
      toggle.title = calendarCollapsed ? "Expand calendar" : "Collapse calendar";
      toggle.addEventListener("click", (e) => {
        e.stopPropagation();
        if (collapsedGanttCalendarIds.has(row.calendarId)) {
          collapsedGanttCalendarIds.delete(row.calendarId);
        } else {
          collapsedGanttCalendarIds.add(row.calendarId);
        }
        renderCalendar();
      });

      const dot = document.createElement("span");
      dot.className = "gantt-label-dot";
      dot.style.background = `hsl(${row.calendarHue}, 78%, 46%)`;
      const text = document.createElement("span");
      text.textContent = row.calendarName;
      title.append(toggle, dot, text);
      label.append(title);
      if (calendarCollapsed) {
        const bar = buildRangeBar(
          row.rangeStart,
          row.rangeEnd,
          `hsl(${row.calendarHue}, 78%, 46%)`,
          row.calendarName
        );
        if (bar) {
          lane.appendChild(bar);
        }
      }
    } else {
      rowEl.dataset.calendarId = row.calendarId;
      lane.dataset.calendarId = row.calendarId;
      label.classList.add("gantt-row-label-event");
      const eventObj = row.event;
      const calendar = row.calendar;
      const title = document.createElement("div");
      title.className = "gantt-row-title";
      title.textContent = eventObj.title;

      const meta = document.createElement("div");
      meta.className = "gantt-row-meta";
      meta.textContent = `${row.calendarName} · ${eventObj.startDate} to ${eventObj.endDate}`;
      label.append(title, meta);

      const barStart = eventObj.startDate < timelineStart ? timelineStart : eventObj.startDate;
      const barEnd = eventObj.endDate > timelineEnd ? timelineEnd : eventObj.endDate;
      let startOffset = 0;
      let spanUnits = 1;
      if (isMonthScale) {
        const startMonthDate = new Date(dateFromKey(barStart).getFullYear(), dateFromKey(barStart).getMonth(), 1);
        const endMonthDate = new Date(dateFromKey(barEnd).getFullYear(), dateFromKey(barEnd).getMonth(), 1);
        startOffset = Math.max(0, diffMonths(timelineStartDate, startMonthDate));
        const endOffset = Math.max(startOffset, diffMonths(timelineStartDate, endMonthDate));
        spanUnits = Math.max(1, endOffset - startOffset + 1);
      } else if (isWeekScale) {
        startOffset = Math.max(0, Math.floor(diffDays(timelineStart, barStart) / 7));
        const endOffset = Math.max(startOffset, Math.floor(diffDays(timelineStart, barEnd) / 7));
        spanUnits = Math.max(1, endOffset - startOffset + 1);
      } else {
        startOffset = Math.max(0, diffDays(timelineStart, barStart));
        spanUnits = Math.max(1, diffDays(barStart, barEnd) + 1);
      }

      const bar = document.createElement("div");
      bar.className = "gantt-bar gantt-event-bar";
      if (ganttEditState && ganttEditState.eventId === eventObj.id) {
        bar.classList.add("is-editing");
      }
      bar.style.left = `${startOffset * unitWidth}px`;
      bar.style.width = `${spanUnits * unitWidth}px`;
      bar.style.background = calendar ? `hsl(${calendar.hue}, 78%, 46%)` : "#2563eb";
      bar.title = `${eventObj.title} (${eventObj.startDate} to ${eventObj.endDate})`;
      const barText = document.createElement("span");
      barText.className = "gantt-bar-text";
      barText.textContent = eventObj.title;

      const leftHandle = document.createElement("span");
      leftHandle.className = "gantt-handle gantt-handle-left";
      leftHandle.addEventListener("mousedown", (e) => {
        if (e.button !== 0) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        hideEventContextMenu();
        startGanttResizeEvent(eventObj, "start");
      });

      const rightHandle = document.createElement("span");
      rightHandle.className = "gantt-handle gantt-handle-right";
      rightHandle.addEventListener("mousedown", (e) => {
        if (e.button !== 0) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        hideEventContextMenu();
        startGanttResizeEvent(eventObj, "end");
      });

      bar.addEventListener("mousedown", (e) => {
        if (e.button !== 0) {
          return;
        }
        if (e.target.classList.contains("gantt-handle")) {
          return;
        }
        if (e.detail > 1) {
          return;
        }
        e.preventDefault();
        hideEventContextMenu();
        startGanttMoveEvent(eventObj, e);
      });

      bar.addEventListener("dblclick", (e) => {
        if (e.button !== 0) {
          return;
        }
        if (e.target.classList.contains("gantt-handle")) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        hideEventContextMenu();
        selectOnlyCalendarEvent(eventObj.id);
        renameEventTitle(eventObj);
      });

      bar.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        e.stopPropagation();
        openEventContextMenu(eventObj, e.clientX, e.clientY);
      });

      bar.append(leftHandle, barText, rightHandle);
      lane.appendChild(bar);
    }

    rowEl.append(label, lane);
    body.appendChild(rowEl);
  });

  ganttShell.appendChild(body);
  const initialScrollLeft = Number.isFinite(ganttScrollLeft) ? ganttScrollLeft : defaultScrollLeft;
  body.scrollLeft = initialScrollLeft;
  timeHead.style.transform = `translateX(${-body.scrollLeft}px)`;
}

function renderWeekdayHeader(visibleDates, columns) {
  if (!weekdaysRow) {
    return;
  }
  weekdaysRow.innerHTML = "";
  weekdaysRow.style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;

  if (columns === 1) {
    const date = visibleDates[0];
    const cell = document.createElement("div");
    cell.textContent = date.toLocaleDateString(undefined, {
      weekday: "long",
      month: "short",
      day: "numeric"
    });
    weekdaysRow.appendChild(cell);
    return;
  }

  visibleDates.slice(0, columns).forEach((date) => {
    const cell = document.createElement("div");
    if (calendarScale === "week") {
      cell.textContent = date.toLocaleDateString(undefined, { weekday: "short", day: "numeric" });
    } else {
      cell.textContent = date.toLocaleDateString(undefined, { weekday: "short" });
    }
    weekdaysRow.appendChild(cell);
  });
}

function renderCalendar() {
  const { visibleDates, columns, rows } = getCalendarVisibleLayout();
  const visibleDateKeysLocal = visibleDates.map((date) => formatKeyFromDate(date));
  visibleDateKeys = visibleDateKeysLocal;

  if (currentView === "list") {
    monthLabel.textContent = "Events Database";
    renderListView();
    renderMiniCalendar();
    return;
  }

  if (currentView === "gantt") {
    const scaleLabel = ganttScale === "week" ? "Week" : (ganttScale === "month" ? "Month" : "Day");
    monthLabel.textContent = `Gantt ${scaleLabel} • ${currentMonth.toLocaleDateString(undefined, {
      month: "long",
      year: "numeric"
    })}`;
    renderGanttView();
    renderMiniCalendar();
    return;
  }

  if (calendarScale === "day") {
    monthLabel.textContent = currentMonth.toLocaleDateString(undefined, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric"
    });
  } else if (calendarScale === "week") {
    const weekStartDate = visibleDates[0];
    const weekEndDate = visibleDates[visibleDates.length - 1];
    monthLabel.textContent = `${formatGanttWeekRange(weekStartDate, weekEndDate)} ${weekEndDate.getFullYear()}`;
  } else {
    monthLabel.textContent = currentMonth.toLocaleDateString(undefined, {
      month: "long",
      year: "numeric"
    });
  }

  renderWeekdayHeader(visibleDates, columns);

  calendarGrid.dataset.cols = String(columns);
  calendarGrid.dataset.rows = String(rows);
  calendarGrid.style.gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
  calendarGrid.style.gridTemplateRows = `repeat(${rows}, minmax(0, 1fr))`;
  calendarGrid.innerHTML = "";
  const today = new Date();
  const calendarMonth = currentMonth.getMonth();

  visibleDates.forEach((date) => {
    const dateKey = formatKeyFromDate(date);
    const dayBtn = document.createElement("button");
    dayBtn.type = "button";
    dayBtn.className = "day-cell";
    dayBtn.dataset.date = dateKey;

    if (calendarScale === "month" && date.getMonth() !== calendarMonth) {
      dayBtn.classList.add("outside");
    }

    const isToday =
      date.getDate() === today.getDate() &&
      date.getMonth() === today.getMonth() &&
      date.getFullYear() === today.getFullYear();

    if (isToday) {
      dayBtn.classList.add("today");
    }

    const number = document.createElement("div");
    number.className = "day-number";
    number.textContent = date.getDate();

    dayBtn.addEventListener("dblclick", (e) => {
      e.preventDefault();
      openEventDialog(dateKey);
    });
    dayBtn.append(number);
    calendarGrid.appendChild(dayBtn);
  });

  renderSpanningEvents(visibleDateKeysLocal, columns, rows);
  renderMiniCalendar();
}

function renderMiniCalendar() {
  if (!miniCalendar || !miniMonthLabel) {
    return;
  }

  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();
  const first = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const offset = (first.getDay() + 6) % 7;
  const todayKey = formatKeyFromDate(new Date());

  miniMonthLabel.textContent = currentMonth.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric"
  });
  miniCalendar.innerHTML = "";

  for (let i = 0; i < offset; i += 1) {
    const spacer = document.createElement("div");
    miniCalendar.appendChild(spacer);
  }

  for (let day = 1; day <= daysInMonth; day += 1) {
    const dateKey = formatDateKey(year, month, day);
    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "mini-day";
    cell.textContent = String(day);
    if (dateKey === todayKey) {
      cell.classList.add("today");
    }
    cell.addEventListener("click", () => {
      currentMonth = calendarScale === "month"
        ? new Date(year, month, 1)
        : new Date(year, month, day);
      selectedDateKey = dateKey;
      renderCalendar();
    });
    cell.addEventListener("dblclick", (e) => {
      e.preventDefault();
      openEventDialog(dateKey);
    });
    miniCalendar.appendChild(cell);
  }
}

function openEventDialog(dateKey) {
  selectedDateKey = dateKey;
  dialogDateLabel.textContent = `Add Event (${dateKey})`;
  eventTextInput.value = "";
  renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
  renderSelectedDateEvents();
  if (typeof eventDialog.showModal === "function") {
    eventDialog.showModal();
  }
}

function addFolder() {
  const name = prompt("Project name:", "New Project");
  if (!name || !name.trim()) {
    return;
  }

  const folder = { id: makeId("folder"), name: name.trim() };
  appState.folders.push(folder);
  saveAppState();
  renderSidebar();
}

function renameFolder(folderId) {
  const folder = appState.folders.find((item) => item.id === folderId);
  if (!folder) {
    return;
  }

  const name = prompt("Rename project:", folder.name);
  if (!name || !name.trim()) {
    return;
  }

  folder.name = name.trim();
  saveAppState();
  renderSidebar();
  renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
}

function addCalendar(folderId) {
  const folder = appState.folders.find((item) => item.id === folderId);
  if (!folder) {
    return;
  }

  const name = prompt("Calendar name:", "New Calendar");
  if (!name || !name.trim()) {
    return;
  }

  const calendar = {
    id: makeId("cal"),
    folderId,
    name: name.trim(),
    visible: true,
    hue: getNextHue()
  };

  appState.calendars.push(calendar);
  appState.selectedCalendarId = calendar.id;
  saveAppState();
  renderSidebar();
  renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
  renderCalendar();
}

function renameCalendar(calendarId) {
  const calendar = appState.calendars.find((item) => item.id === calendarId);
  if (!calendar) {
    return;
  }

  const name = prompt("Rename calendar:", calendar.name);
  if (!name || !name.trim()) {
    return;
  }

  calendar.name = name.trim();
  saveAppState();
  renderSidebar();
  renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
  renderCalendar();
}

eventForm.addEventListener("submit", (e) => {
  e.preventDefault();

  if (e.submitter && e.submitter.value === "cancel") {
    eventDialog.close();
    return;
  }

  const newEvent = eventTextInput.value.trim();
  const calendarId = eventCalendarSelect.value || appState.selectedCalendarId;

  if (!newEvent || !selectedDateKey || !calendarId) {
    return;
  }

  addEventIfMissing(newEvent, calendarId, selectedDateKey, selectedDateKey);
  appState.selectedCalendarId = calendarId;
  saveAppState();
  renderSidebar();
  renderCalendar();
  renderSelectedDateEvents();
  eventTextInput.value = "";
});

addFolderBtn.addEventListener("click", addFolder);
if (unhideAllBtn) {
  unhideAllBtn.addEventListener("click", () => {
    unhideAllCalendars();
  });
}
cancelEventBtn.addEventListener("click", () => {
  eventDialog.close();
});

prevMonthBtn.addEventListener("click", () => {
  if (currentView === "month") {
    shiftCalendarByStep(-1);
  } else {
    currentMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1);
  }
  monthWheelAccumulator = 0;
  ganttScrollLeft = null;
  renderCalendar();
});

nextMonthBtn.addEventListener("click", () => {
  if (currentView === "month") {
    shiftCalendarByStep(1);
  } else {
    currentMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1);
  }
  monthWheelAccumulator = 0;
  ganttScrollLeft = null;
  renderCalendar();
});

todayBtn.addEventListener("click", () => {
  const now = new Date();
  if (currentView === "month" && calendarScale !== "month") {
    currentMonth = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  } else {
    currentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  }
  monthWheelAccumulator = 0;
  ganttScrollLeft = null;
  renderCalendar();
});

calendarBoard.addEventListener("wheel", handleMonthBoardWheel, { passive: false });
calendarBoard.addEventListener("mousedown", (e) => {
  if (currentView !== "month") {
    return;
  }
  if (e.target.closest(".event-chip")) {
    return;
  }
  if (selectedCalendarEventIds.size) {
    clearSelectedCalendarEvents();
    syncRenderedCalendarEventSelection();
  }
});

importCsvBtn.addEventListener("click", async () => {
  const file = csvFileInput.files && csvFileInput.files[0];
  const calendar = getCalendarById(appState.selectedCalendarId);

  if (!calendar) {
    importStatus.textContent = "Select a calendar first.";
    return;
  }

  if (!file) {
    importStatus.textContent = "Select a CSV file first.";
    return;
  }

  const csvText = await file.text();
  const result = importEventsFromCsv(csvText, calendar.id);

  if (result.missingColumns) {
    importStatus.textContent = "CSV must include Subject and Start Date columns.";
    return;
  }

  importStatus.textContent = `Imported ${result.imported} events into ${calendar.name}. Skipped ${result.invalidRows} invalid rows.`;
  renderCalendar();
  if (eventDialog.open && selectedDateKey) {
    renderSelectedDateEvents();
  }
});

if (exportIcsBtn) {
  exportIcsBtn.addEventListener("click", () => {
    exportSelectedCalendarsToIcs();
  });
}
if (exportBackupBtn) {
  exportBackupBtn.addEventListener("click", () => {
    exportJsonBackup();
  });
}
if (importBackupBtn && backupFileInput) {
  importBackupBtn.addEventListener("click", () => {
    backupFileInput.click();
  });
  backupFileInput.addEventListener("change", async () => {
    const file = backupFileInput.files && backupFileInput.files[0];
    await importJsonBackup(file || null);
    backupFileInput.value = "";
  });
}

document.addEventListener("click", (e) => {
  if (eventContextMenu.hidden) {
    return;
  }

  if (!eventContextMenu.contains(e.target)) {
    hideEventContextMenu();
  }
});

document.addEventListener("contextmenu", (e) => {
  if (!e.target.closest(".event-chip")) {
    hideEventContextMenu();
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    hideEventContextMenu();
  }
});

function shouldSkipGlobalUndoShortcut(target) {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  if (target.closest(".sheet-cell")) {
    return false;
  }
  return !!target.closest("input, textarea, select, [contenteditable='true']");
}

document.addEventListener("keydown", (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.key.toLowerCase() !== "z") {
    return;
  }
  if (shouldSkipGlobalUndoShortcut(e.target)) {
    return;
  }
  e.preventDefault();
  if (e.shiftKey) {
    redoAppStateChange();
    return;
  }
  undoAppStateChange();
});

listTableBody.addEventListener("copy", (e) => {
  if (currentView !== "list" || !selectedListRange) {
    return;
  }
  const matrix = getSelectedListMatrix();
  if (!matrix.length) {
    return;
  }
  e.preventDefault();
  const text = matrix.map((row) => row.join("\t")).join("\n");
  e.clipboardData.setData("text/plain", text);
});

listTableBody.addEventListener("cut", (e) => {
  if (currentView !== "list" || !selectedListRange) {
    return;
  }
  const matrix = getSelectedListMatrix();
  if (!matrix.length) {
    return;
  }
  e.preventDefault();
  const text = matrix.map((row) => row.join("\t")).join("\n");
  e.clipboardData.setData("text/plain", text);
  clearSelectedListCells();
});

listTableBody.addEventListener("paste", (e) => {
  if (currentView !== "list" || !selectedListCell) {
    return;
  }
  const text = e.clipboardData.getData("text/plain");
  if (!text) {
    return;
  }

  e.preventDefault();
  const lines = text.replace(/\r/g, "").split("\n");
  if (lines.length && lines[lines.length - 1] === "") {
    lines.pop();
  }
  const matrix = lines.map((line) => line.split("\t"));
  if (!matrix.length) {
    return;
  }
  const bounds = selectedListRange ? getListSelectionBounds(selectedListRange) : null;
  const startRow = bounds ? bounds.startRow : selectedListCell.row;
  const startCol = bounds ? bounds.startCol : selectedListCell.col;
  applyMatrixPaste(startRow, startCol, matrix);
});

document.addEventListener("keydown", (e) => {
  if (currentView !== "list" || !selectedListCell) {
    return;
  }
  const inSheet = !!(e.target && e.target.closest && e.target.closest(".sheet-cell"));
  if (!inSheet && !selectedListRange) {
    return;
  }

  const maxRow = getMaxListRow();
  const maxCol = getMaxListCol();
  let nextRow = selectedListCell.row;
  let nextCol = selectedListCell.col;
  const anchor = listSelectionAnchor || selectedListCell;

  if ((e.key === "Delete" || e.key === "Backspace") && selectedListAxis) {
    e.preventDefault();
    if (selectedListAxis.type === "row") {
      deleteSelectedListRows();
      return;
    }
    if (selectedListAxis.type === "col") {
      deleteSelectedListColumns();
      return;
    }
  }

  if (e.key === "Tab") {
    e.preventDefault();
    nextCol = selectedListCell.col + (e.shiftKey ? -1 : 1);
    if (e.shiftKey && nextCol < 0) {
      nextCol = maxCol;
      nextRow -= 1;
    } else if (!e.shiftKey && nextCol > maxCol) {
      nextCol = 0;
      nextRow += 1;
    }

    if (!e.shiftKey && nextRow > maxRow) {
      const created = createListEvent();
      if (created) {
        saveAppState();
        renderSidebar();
        renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
        renderCalendar();
        renderListView();
        nextRow = getVisibleListRows().findIndex((event) => event.id === created.id);
      } else {
        nextRow = maxRow;
      }
    }

    nextRow = Math.max(0, Math.min(getMaxListRow(), nextRow));
    nextCol = Math.max(0, Math.min(maxCol, nextCol));
    setListSelection(nextRow, nextCol, nextRow, nextCol);
    return;
  }

  if (e.key === "Enter") {
    e.preventDefault();
    nextRow = selectedListCell.row + (e.shiftKey ? -1 : 1);
    if (!e.shiftKey && nextRow > maxRow) {
      const created = createListEvent();
      if (created) {
        saveAppState();
        renderSidebar();
        renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
        renderCalendar();
        renderListView();
        nextRow = getVisibleListRows().findIndex((event) => event.id === created.id);
      } else {
        nextRow = maxRow;
      }
    }
    nextRow = Math.max(0, Math.min(getMaxListRow(), nextRow));
    setListSelection(nextRow, nextCol, nextRow, nextCol);
    return;
  }

  if (e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "ArrowDown") {
    if (!e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      if (e.key === "ArrowLeft") {
        nextCol = Math.max(0, selectedListCell.col - 1);
      }
      if (e.key === "ArrowRight") {
        nextCol = Math.min(maxCol, selectedListCell.col + 1);
      }
      if (e.key === "ArrowUp") {
        nextRow = Math.max(0, selectedListCell.row - 1);
      }
      if (e.key === "ArrowDown") {
        nextRow = Math.min(maxRow, selectedListCell.row + 1);
      }
      if (e.shiftKey) {
        setListSelection(anchor.row, anchor.col, nextRow, nextCol);
      } else {
        setListSelection(nextRow, nextCol, nextRow, nextCol);
      }
      return;
    }
  }

  if ((e.key === "Backspace" || e.key === "Delete") && (e.metaKey || e.ctrlKey)) {
    e.preventDefault();
    if (selectedListAxis && selectedListAxis.type === "row") {
      deleteSelectedListRows();
      return;
    }
    if (selectedListAxis && selectedListAxis.type === "col") {
      deleteSelectedListColumns();
      return;
    }
    clearSelectedListCells();
    setListSelection(selectedListCell.row, selectedListCell.col, selectedListCell.row, selectedListCell.col);
    return;
  }

  if (e.key === "Delete") {
    const bounds = selectedListRange ? getListSelectionBounds(selectedListRange) : null;
    if (!bounds) {
      return;
    }
    const count = (bounds.endRow - bounds.startRow + 1) * (bounds.endCol - bounds.startCol + 1);
    if (count <= 1) {
      return;
    }
    e.preventDefault();
    clearSelectedListCells();
    setListSelection(selectedListCell.row, selectedListCell.col, selectedListCell.row, selectedListCell.col);
    return;
  }

  if (e.key === "Escape") {
    const target = e.target.closest(".sheet-cell");
    if (target) {
      target.blur();
    }
    setListSelection(nextRow, nextCol, nextRow, nextCol);
  }
});

listTableBody.addEventListener("mousedown", (e) => {
  if (!e.target.closest(".sheet-cell")) {
    return;
  }
  isPointerSelectingListRange = true;
});

listTableBody.addEventListener("selectstart", (e) => {
  if (isPointerSelectingListRange) {
    e.preventDefault();
  }
});

document.addEventListener("mouseup", () => {
  isPointerSelectingListRange = false;
});

window.addEventListener("resize", () => {
  if (resizeRenderHandle) {
    cancelAnimationFrame(resizeRenderHandle);
  }
  resizeRenderHandle = requestAnimationFrame(() => {
    renderCalendar();
    resizeRenderHandle = null;
  });
});

viewMonthBtn.addEventListener("click", () => setView("month"));
viewListBtn.addEventListener("click", () => setView("list"));
if (viewGanttBtn) {
  viewGanttBtn.addEventListener("click", () => setView("gantt"));
}
if (ganttDayScaleBtn) {
  ganttDayScaleBtn.addEventListener("click", () => setGanttScale("day"));
}
if (ganttWeekScaleBtn) {
  ganttWeekScaleBtn.addEventListener("click", () => setGanttScale("week"));
}
if (ganttMonthScaleBtn) {
  ganttMonthScaleBtn.addEventListener("click", () => setGanttScale("month"));
}
if (calendarDayBtn) {
  calendarDayBtn.addEventListener("click", () => setCalendarScale("day"));
}
if (calendarWeekBtn) {
  calendarWeekBtn.addEventListener("click", () => setCalendarScale("week"));
}
if (calendarMonthBtn) {
  calendarMonthBtn.addEventListener("click", () => setCalendarScale("month"));
}
newListEventBtn.addEventListener("click", addEventFromList);
if (listUndoBtn) {
  listUndoBtn.addEventListener("click", () => {
    undoAppStateChange();
  });
}
addListColumnBtn.addEventListener("click", addListColumn);

window.calendarBridge = {
  exportRows: exportCalendarRowsForSheet,
  applyRows: applySheetRowsToCalendar,
  getCalendarNames: getCalendarNamesForSheet,
  getProjectNames: getProjectNamesForSheet
};

renderSidebar();
renderCalendarPicker(eventCalendarSelect, appState.selectedCalendarId);
syncUndoControls();
setView("month");
