(function () {
  const SHEET_BUILD = "20260219q";
  const listView = document.getElementById("listView");
  if (!listView) {
    return;
  }

  const addColBtn = document.getElementById("addListColumnBtn");
  const addTopRowBtn = document.getElementById("newListEventBtn");
  const tableWrap = listView.querySelector(".list-table-wrap");
  if (!addColBtn || !addTopRowBtn || !tableWrap) {
    return;
  }
  const listActions = listView.querySelector(".list-actions");
  let addBottomRowBtn = document.getElementById("newListEventBottomBtn");
  if (!addBottomRowBtn && listActions) {
    addBottomRowBtn = document.createElement("button");
    addBottomRowBtn.type = "button";
    addBottomRowBtn.id = "newListEventBottomBtn";
    addBottomRowBtn.className = "nav-btn";
    addBottomRowBtn.textContent = "+ Bottom Row";
    listActions.appendChild(addBottomRowBtn);
  }

  const BASE_KINDS = ["project_name", "calendar_name", "event_name", "start_date", "end_date", "all_day"];

  let state = { columns: [], rows: [], cells: {} };
  let selection = { startRow: 0, endRow: 0, startCol: 0, endCol: 0, mode: "cell" };
  let anchor = { row: 0, col: 0 };
  let selecting = false;
  let editing = null;
  let isApplyingToCalendar = false;
  let isSyncingFromCalendar = false;
  const undoStack = [];
  const redoStack = [];
  const HISTORY_LIMIT = 50;

  const rowHeight = 34;
  const rowHeaderWidth = 58;
  const columnWidth = 220;
  const overscan = 14;

  const pendingUpdates = new Map();
  let saveTimer = null;

  let undoBtn = null;
  let sheetCount = null;
  const baseRenderListView = typeof window.renderListView === "function" ? window.renderListView : null;
  let renderedRowCount = 0;
  let grid = null;
  let colStrip = null;
  let rowStrip = null;
  let scroll = null;
  let canvas = null;

  function mountSheetUi() {
    if (listActions) {
      if (!sheetCount) {
        sheetCount = document.createElement("span");
        sheetCount.className = "sheet-count";
        sheetCount.id = "sheetCount";
        sheetCount.textContent = "Rows: 0";
        listActions.prepend(sheetCount);
      }

      if (!undoBtn) {
        undoBtn = document.createElement("button");
        undoBtn.type = "button";
        undoBtn.className = "nav-btn";
        undoBtn.id = "undoSheetBtn";
        undoBtn.textContent = "Undo";
        undoBtn.disabled = true;
        listActions.prepend(undoBtn);
      }
    }

    tableWrap.innerHTML = `
      <div class="sheet-grid" id="sheetGrid" tabindex="0">
        <div class="sheet-col-strip" id="sheetColStrip"></div>
        <div class="sheet-body" id="sheetBody">
          <div class="sheet-row-strip" id="sheetRowStrip"></div>
          <div class="sheet-scroll" id="sheetScroll">
            <div class="sheet-canvas" id="sheetCanvas"></div>
          </div>
        </div>
      </div>
    `;

    grid = document.getElementById("sheetGrid");
    colStrip = document.getElementById("sheetColStrip");
    rowStrip = document.getElementById("sheetRowStrip");
    scroll = document.getElementById("sheetScroll");
    canvas = document.getElementById("sheetCanvas");
  }

  async function api(path, options = {}) {
    const response = await fetch(path, {
      headers: { "Content-Type": "application/json" },
      ...options
    });
    if (!response.ok) {
      const text = await response.text();
      throw new Error(text || `Request failed: ${response.status}`);
    }
    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      return response.json();
    }
    return null;
  }

  function getCellValue(rowId, colId) {
    return (state.cells[String(rowId)] && state.cells[String(rowId)][String(colId)]) || "";
  }

  function cloneState(inputState) {
    return JSON.parse(JSON.stringify(inputState));
  }

  function updateUndoButton() {
    if (undoBtn) {
      undoBtn.disabled = undoStack.length === 0;
    }
    updateSheetCount();
  }

  function updateSheetCount() {
    if (!sheetCount) {
      return;
    }
    const eventColumn = state.columns.find((column) => column.kind === "event_name");
    let filled = 0;
    const rows = Array.from(state.rows || []).filter(Boolean);
    if (eventColumn) {
      rows.forEach((row) => {
        if (String(getCellValue(row.id, eventColumn.id) || "").trim()) {
          filled += 1;
        }
      });
    }
    sheetCount.textContent = `Build: ${SHEET_BUILD} | Rows: ${rows.length} | Rendered: ${renderedRowCount} | Filled: ${filled}`;
  }

  function expectedRowCount() {
    return Array.from(state.rows || []).filter(Boolean).length;
  }

  function ensureRenderedRowCount() {
    const expected = expectedRowCount();
    if (rowStrip.childElementCount !== expected || renderedRowCount !== expected) {
      renderRows();
    }
  }

  function pushUndoSnapshot() {
    undoStack.push(cloneState(state));
    if (undoStack.length > HISTORY_LIMIT) {
      undoStack.shift();
    }
    redoStack.length = 0;
    updateUndoButton();
  }

  async function replaceSheetState(nextState) {
    await api("/api/sheet/replace", {
      method: "POST",
      body: JSON.stringify({ state: nextState })
    });
    const fresh = await api("/api/sheet");
    state = fresh;
    normalizeSheetState();
    normalizeSelection();
    render();
  }

  function normalizeSheetState() {
    state.columns = (Array.isArray(state.columns) ? state.columns : [])
      .filter((column) => column && Number.isFinite(Number(column.id)))
      .sort((a, b) => (Number(a.position || 0) - Number(b.position || 0)) || (Number(a.id) - Number(b.id)));

    state.rows = (Array.isArray(state.rows) ? state.rows : [])
      .filter((row) => row && Number.isFinite(Number(row.id)))
      .sort((a, b) => (Number(a.position || 0) - Number(b.position || 0)) || (Number(a.id) - Number(b.id)));

    if (!state.cells || typeof state.cells !== "object") {
      state.cells = {};
    }
  }

  async function replaceSheetFromCalendarRows(options = {}) {
    const trackUndo = options.trackUndo !== false;
    if (!window.calendarBridge || typeof window.calendarBridge.exportRows !== "function") {
      return;
    }

    const sourceRows = window.calendarBridge.exportRows();
    if (!Array.isArray(sourceRows)) {
      return;
    }

    if (trackUndo) {
      pushUndoSnapshot();
    }
    const orderedColumns = [...state.columns];
    const existingRows = [...state.rows];
    let nextRowId = existingRows.reduce((max, row) => Math.max(max, Number(row.id) || 0), 0) + 1;

    const nextRows = sourceRows.map((_, idx) => {
      const existing = existingRows[idx];
      if (existing) {
        return { id: Number(existing.id), position: idx };
      }
      const id = nextRowId;
      nextRowId += 1;
      return { id, position: idx };
    });

    const columnByKind = Object.fromEntries(orderedColumns.map((column) => [column.kind, column]));
    const cells = {};
    nextRows.forEach((row, index) => {
      const source = sourceRows[index] || {};
      const rowCells = {};
      BASE_KINDS.forEach((kind) => {
        const col = columnByKind[kind];
        if (!col) {
          return;
        }
        rowCells[String(col.id)] = String(source[kind] || "");
      });
      cells[String(row.id)] = rowCells;
    });

    await replaceSheetState({
      columns: orderedColumns.map((column, idx) => ({
        id: Number(column.id),
        name: column.name,
        kind: column.kind || "custom",
        position: idx
      })),
      rows: nextRows,
      cells
    });
  }

  async function undoLastAction() {
    if (!undoStack.length) {
      return;
    }
    redoStack.push(cloneState(state));
    const previous = undoStack.pop();
    await replaceSheetState(previous);
    updateUndoButton();
  }

  function setCellValue(rowId, colId, value) {
    const rowKey = String(rowId);
    const colKey = String(colId);
    if (!state.cells[rowKey]) {
      state.cells[rowKey] = {};
    }
    state.cells[rowKey][colKey] = value;
  }

  function normalizeDateInputValue(value) {
    const text = String(value || "").trim();
    if (!text) {
      return "";
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      return text;
    }
    return text;
  }

  function uniqueText(values) {
    const out = [];
    const seen = new Set();
    (values || []).forEach((value) => {
      const text = String(value || "").trim();
      if (!text) {
        return;
      }
      const key = text.toLowerCase();
      if (seen.has(key)) {
        return;
      }
      seen.add(key);
      out.push(text);
    });
    return out;
  }

  function getCalendarNameOptions(row, previousValue) {
    const projectColumn = kindColumn("project_name");
    const rowProjectName = projectColumn ? String(getCellValue(row.id, projectColumn.id) || "").trim() : "";
    const normalizedProjectName = rowProjectName.toLowerCase();
    const bridgeNames =
      window.calendarBridge && typeof window.calendarBridge.getCalendarNames === "function"
        ? window.calendarBridge.getCalendarNames(rowProjectName)
        : [];

    const calendarColumn = kindColumn("calendar_name");
    const valuesFromSheet = calendarColumn
      ? state.rows
        .filter((candidateRow) => {
          if (!normalizedProjectName) {
            return true;
          }
          if (!projectColumn) {
            return false;
          }
          return String(getCellValue(candidateRow.id, projectColumn.id) || "").trim().toLowerCase() === normalizedProjectName;
        })
        .map((candidateRow) => getCellValue(candidateRow.id, calendarColumn.id))
      : [];

    const options = uniqueText([
      ...bridgeNames,
      ...valuesFromSheet,
      previousValue
    ]);
    if (!rowProjectName && !options.length) {
      options.push("General");
    }
    return options;
  }

  function getProjectNameOptions(previousValue) {
    const bridgeNames =
      window.calendarBridge && typeof window.calendarBridge.getProjectNames === "function"
        ? window.calendarBridge.getProjectNames()
        : [];

    const projectColumn = kindColumn("project_name");
    const valuesFromSheet = projectColumn
      ? state.rows.map((candidateRow) => getCellValue(candidateRow.id, projectColumn.id))
      : [];

    const options = uniqueText([
      ...bridgeNames,
      ...valuesFromSheet,
      previousValue
    ]);
    if (!options.length) {
      options.push("Personal");
    }
    return options;
  }

  function openNativeDatePicker(input) {
    if (!input || input.type !== "date") {
      return;
    }
    if (typeof input.showPicker === "function") {
      try {
        input.showPicker();
      } catch (error) {
        // Ignore browsers that gate showPicker() behind specific gestures.
      }
    }
  }

  function openCellEditor(cell, rowIndex, colIndex, row, column) {
    if (editing) {
      return;
    }
    const rowId = row.id;
    const colId = column.id;
    const previousValue = getCellValue(rowId, colId);
    const isProjectColumn = column.kind === "project_name";
    const isCalendarColumn = column.kind === "calendar_name";
    const isDateColumn = column.kind === "start_date" || column.kind === "end_date";
    const usePickerEditor = isProjectColumn || isCalendarColumn;

    let input = null;
    let cellPicker = null;
    if (usePickerEditor) {
      const editor = document.createElement("input");
      editor.className = "sheet-cell-editor";
      editor.type = "text";
      editor.value = previousValue;

      const options = isProjectColumn
        ? getProjectNameOptions(previousValue)
        : getCalendarNameOptions(row, previousValue);
      const picker = document.createElement("select");
      picker.className = "sheet-calendar-picker";

      const promptOption = document.createElement("option");
      promptOption.value = "";
      promptOption.textContent = "▼";
      picker.appendChild(promptOption);

      options.forEach((name) => {
        const option = document.createElement("option");
        option.value = name;
        option.textContent = name;
        picker.appendChild(option);
      });
      picker.value = "";

      const wrap = document.createElement("div");
      wrap.className = "sheet-calendar-editor-wrap";
      wrap.appendChild(editor);
      wrap.appendChild(picker);

      editor._calendarWrap = wrap;
      cellPicker = picker;
      input = editor;
    } else {
      const editor = document.createElement("input");
      editor.className = "sheet-cell-editor";
      editor.type = isDateColumn ? "date" : "text";
      editor.value = isDateColumn ? normalizeDateInputValue(previousValue) : previousValue;
      input = editor;
    }

    cell.classList.add("editing");
    cell.textContent = "";
    if (usePickerEditor && input._calendarWrap) {
      cell.appendChild(input._calendarWrap);
    } else {
      cell.appendChild(input);
    }

    editing = { rowIndex, colIndex };
    input.focus();
    if (typeof input.select === "function") {
      input.select();
    }
    if (isDateColumn) {
      requestAnimationFrame(() => openNativeDatePicker(input));
      input.addEventListener("focus", () => {
        requestAnimationFrame(() => openNativeDatePicker(input));
      });
      input.addEventListener("click", () => openNativeDatePicker(input));
    }

    let finalized = false;
    const finish = (commit) => {
      if (finalized) {
        return;
      }
      finalized = true;
      const nextValue = commit ? String(input.value || "").trim() : previousValue;
      cell.classList.remove("editing");
      cell.textContent = nextValue;
      editing = null;

      if (nextValue !== previousValue) {
        pushUndoSnapshot();
        setCellValue(rowId, colId, nextValue);
        pendingUpdates.set(`${rowId}:${colId}`, { rowId, columnId: colId, value: nextValue });
        scheduleAutosave();
      }
      applySelectionToDom();
    };

    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        finish(true);
        moveSelection(1, 0);
      }
      if (e.key === "Escape") {
        e.preventDefault();
        finish(false);
      }
      if (e.key === "Tab") {
        e.preventDefault();
        finish(true);
        moveSelection(0, e.shiftKey ? -1 : 1);
      }
    });

    input.addEventListener("blur", () => {
      if (usePickerEditor) {
        requestAnimationFrame(() => {
          if (cell.contains(document.activeElement)) {
            return;
          }
          finish(true);
        });
        return;
      }
      finish(true);
    });

    if (cellPicker) {
      cellPicker.addEventListener("change", () => {
        if (!cellPicker.value) {
          return;
        }
        input.value = cellPicker.value;
        finish(true);
      });
      cellPicker.addEventListener("blur", () => {
        requestAnimationFrame(() => {
          if (cell.contains(document.activeElement)) {
            return;
          }
          finish(true);
        });
      });
    }
  }

  function normalizeSelection() {
    if (!state.rows.length || !state.columns.length) {
      selection = { startRow: 0, endRow: 0, startCol: 0, endCol: 0, mode: "cell" };
      anchor = { row: 0, col: 0 };
      return;
    }
    const maxRow = state.rows.length - 1;
    const maxCol = state.columns.length - 1;
    selection.startRow = Math.max(0, Math.min(selection.startRow, maxRow));
    selection.endRow = Math.max(0, Math.min(selection.endRow, maxRow));
    selection.startCol = Math.max(0, Math.min(selection.startCol, maxCol));
    selection.endCol = Math.max(0, Math.min(selection.endCol, maxCol));
    anchor.row = Math.max(0, Math.min(anchor.row, maxRow));
    anchor.col = Math.max(0, Math.min(anchor.col, maxCol));
  }

  function isSelected(rowIndex, colIndex) {
    return (
      rowIndex >= selection.startRow &&
      rowIndex <= selection.endRow &&
      colIndex >= selection.startCol &&
      colIndex <= selection.endCol
    );
  }

  function applySelectionToDom() {
    grid.dataset.selectionMode = selection.mode;
    const active = activeCell();
    canvas.querySelectorAll(".sheet-cell").forEach((cell) => {
      const row = Number(cell.dataset.row);
      const col = Number(cell.dataset.col);
      const selected = isSelected(row, col);
      cell.classList.toggle("selected", selected);
      cell.classList.toggle("row-selected", selection.mode === "row" && selected);
      cell.classList.toggle("col-selected", selection.mode === "col" && selected);
      cell.classList.toggle("active", row === active.row && col === active.col);
    });

    rowStrip.querySelectorAll(".sheet-row-head").forEach((head) => {
      const row = Number(head.dataset.row);
      head.classList.toggle("selected", selection.mode === "row" && row >= selection.startRow && row <= selection.endRow);
    });

    colStrip.querySelectorAll(".sheet-col-head").forEach((head) => {
      const col = Number(head.dataset.col);
      head.classList.toggle("selected", selection.mode === "col" && col >= selection.startCol && col <= selection.endCol);
    });

    const selectionObj = window.getSelection && window.getSelection();
    if (selectionObj && !editing) {
      selectionObj.removeAllRanges();
    }
  }

  function setSelection(r1, c1, r2, c2, mode = "cell", options = {}) {
    selection = {
      startRow: Math.min(r1, r2),
      endRow: Math.max(r1, r2),
      startCol: Math.min(c1, c2),
      endCol: Math.max(c1, c2),
      mode
    };
    normalizeSelection();
    if (options.render === false) {
      applySelectionToDom();
      return;
    }
    render();
  }

  function activeCell() {
    return { row: selection.endRow, col: selection.endCol };
  }

  function visibleWindow() {
    const viewTop = scroll.scrollTop;
    const viewHeight = scroll.clientHeight;
    const start = Math.max(0, Math.floor(viewTop / rowHeight) - overscan);
    const end = Math.min(state.rows.length - 1, Math.ceil((viewTop + viewHeight) / rowHeight) + overscan);
    return { start, end };
  }

  function kindColumn(kind) {
    return state.columns.find((column) => column.kind === kind) || null;
  }

  function findColumnByKindOrName(kind, name) {
    const byKind = kindColumn(kind);
    if (byKind) {
      return byKind;
    }
    const target = String(name || "").trim().toLowerCase();
    return state.columns.find((column) => String(column.name || "").trim().toLowerCase() === target) || null;
  }

  function hasAnySheetData() {
    return Object.values(state.cells || {}).some((rowMap) =>
      Object.values(rowMap || {}).some((value) => String(value || "").trim() !== "")
    );
  }

  async function ensureMinimumRows(count) {
    while (state.rows.length < count) {
      const created = await api("/api/rows", { method: "POST" });
      state.rows.push(created);
    }
  }

  async function seedFromCalendarBridgeIfEmpty() {
    if (hasAnySheetData()) {
      return;
    }
    if (!window.calendarBridge || typeof window.calendarBridge.exportRows !== "function") {
      return;
    }

    const sourceRows = window.calendarBridge.exportRows();
    if (!Array.isArray(sourceRows) || !sourceRows.length) {
      return;
    }

    await ensureMinimumRows(sourceRows.length);

    const columnsByKind = {
      project_name: findColumnByKindOrName("project_name", "Project Name"),
      calendar_name: findColumnByKindOrName("calendar_name", "Calendar Name"),
      event_name: findColumnByKindOrName("event_name", "Event Name"),
      start_date: findColumnByKindOrName("start_date", "Start Date"),
      end_date: findColumnByKindOrName("end_date", "End Date"),
      all_day: findColumnByKindOrName("all_day", "All Day")
    };

    const updates = [];
    sourceRows.forEach((rowObj, rowIndex) => {
      const row = state.rows[rowIndex];
      if (!row) {
        return;
      }
      BASE_KINDS.forEach((kind) => {
        const column = columnsByKind[kind];
        if (!column) {
          return;
        }
        const value = String(rowObj[kind] || "");
        setCellValue(row.id, column.id, value);
        updates.push({ rowId: row.id, columnId: column.id, value });
      });
    });

    if (updates.length) {
      await api("/api/cells/batch", { method: "POST", body: JSON.stringify({ updates }) });
    }
  }

  function buildSheetRowsForCalendar() {
    const projectCol = findColumnByKindOrName("project_name", "Project Name");
    const calendarCol = findColumnByKindOrName("calendar_name", "Calendar Name");
    const eventCol = findColumnByKindOrName("event_name", "Event Name");
    const startCol = findColumnByKindOrName("start_date", "Start Date");
    const endCol = findColumnByKindOrName("end_date", "End Date");
    const allDayCol = findColumnByKindOrName("all_day", "All Day");

    return state.rows.map((row) => ({
      project_name: projectCol ? getCellValue(row.id, projectCol.id) : "",
      calendar_name: calendarCol ? getCellValue(row.id, calendarCol.id) : "",
      event_name: eventCol ? getCellValue(row.id, eventCol.id) : "",
      start_date: startCol ? getCellValue(row.id, startCol.id) : "",
      end_date: endCol ? getCellValue(row.id, endCol.id) : "",
      all_day: allDayCol ? getCellValue(row.id, allDayCol.id) : "TRUE"
    }));
  }

  function syncCalendarFromSheet() {
    if (!window.calendarBridge || typeof window.calendarBridge.applyRows !== "function") {
      return;
    }
    if (isApplyingToCalendar) {
      return;
    }
    isApplyingToCalendar = true;
    try {
      window.calendarBridge.applyRows(buildSheetRowsForCalendar());
    } finally {
      isApplyingToCalendar = false;
    }
  }

  function renderHeaders() {
    colStrip.innerHTML = "";

    const corner = document.createElement("div");
    corner.className = "sheet-corner";
    corner.textContent = "#";
    corner.addEventListener("click", () => {
      if (!state.rows.length || !state.columns.length) {
        return;
      }
      setSelection(0, 0, state.rows.length - 1, state.columns.length - 1, "cell");
    });
    colStrip.appendChild(corner);

    state.columns.forEach((column, idx) => {
      const head = document.createElement("div");
      head.className = "sheet-col-head";
      head.style.left = `${rowHeaderWidth + idx * columnWidth}px`;
      head.style.width = `${columnWidth}px`;
      head.textContent = column.name;
      head.draggable = true;
      head.dataset.col = String(idx);

      head.addEventListener("click", () => {
        anchor = { row: 0, col: idx };
        setSelection(0, idx, state.rows.length - 1, idx, "col");
      });

      head.addEventListener("dblclick", () => startHeaderRename(idx));

      head.addEventListener("dragstart", (e) => {
        e.dataTransfer.setData("text/plain", String(idx));
      });

      head.addEventListener("dragover", (e) => e.preventDefault());
      head.addEventListener("drop", async (e) => {
        e.preventDefault();
        const from = Number(e.dataTransfer.getData("text/plain"));
        const to = idx;
        if (from === to || Number.isNaN(from)) {
          return;
        }
        const reordered = [...state.columns];
        const [moved] = reordered.splice(from, 1);
        reordered.splice(to, 0, moved);
        pushUndoSnapshot();
        state.columns = reordered;
        render();
        await api("/api/columns/reorder", {
          method: "PATCH",
          body: JSON.stringify({ order: state.columns.map((c) => c.id) })
        });
      });

      colStrip.appendChild(head);
    });

    colStrip.style.width = `${rowHeaderWidth + state.columns.length * columnWidth}px`;
    applySelectionToDom();
  }

  function startHeaderRename(colIndex) {
    const column = state.columns[colIndex];
    if (!column) {
      return;
    }
    const head = colStrip.querySelector(`.sheet-col-head[data-col="${colIndex}"]`);
    if (!head) {
      return;
    }

    const input = document.createElement("input");
    input.className = "sheet-head-input";
    input.value = column.name;
    head.textContent = "";
    head.appendChild(input);
    input.focus();
    input.select();

    let done = false;
    const commit = async () => {
      if (done) {
        return;
      }
      done = true;
      const next = input.value.trim() || column.name;
      if (next !== column.name) {
        pushUndoSnapshot();
      }
      column.name = next;
      renderHeaders();
      await api(`/api/columns/${column.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: next })
      });
    };

    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        commit();
      }
      if (e.key === "Escape") {
        done = true;
        renderHeaders();
      }
    });
    input.addEventListener("blur", commit);
  }

  function renderRows() {
    const rows = Array.from(state.rows || []).filter(Boolean);
    renderedRowCount = 0;

    rowStrip.innerHTML = "";
    rowStrip.style.transform = `translateY(${-scroll.scrollTop}px)`;
    canvas.innerHTML = "";
    canvas.style.width = `${state.columns.length * columnWidth}px`;

    const rowsLayer = document.createElement("div");
    rowsLayer.className = "sheet-rows-layer";
    rowsLayer.style.width = `${state.columns.length * columnWidth}px`;
    rowsLayer.style.height = `${rows.length * rowHeight}px`;
    rowsLayer.style.display = "grid";
    rowsLayer.style.gridTemplateColumns = `${state.columns.length * columnWidth}px`;
    rowsLayer.style.gridAutoRows = `${rowHeight}px`;

    for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
      const row = rows[rowIndex];
      if (!row) {
        continue;
      }

      const rowHead = document.createElement("div");
      rowHead.className = "sheet-row-head";
      rowHead.dataset.row = String(rowIndex);
      rowHead.style.top = `${rowIndex * rowHeight}px`;
      rowHead.style.height = `${rowHeight}px`;
      rowHead.textContent = String(rowIndex + 1);
      rowHead.addEventListener("click", () => {
        anchor = { row: rowIndex, col: 0 };
        setSelection(rowIndex, 0, rowIndex, state.columns.length - 1, "row");
      });
      rowStrip.appendChild(rowHead);

      const rowLine = document.createElement("div");
      rowLine.className = "sheet-row-line";
      rowLine.style.display = "grid";
      rowLine.style.gridTemplateColumns = `repeat(${state.columns.length}, ${columnWidth}px)`;
      rowLine.style.height = `${rowHeight}px`;
      rowLine.dataset.row = String(rowIndex);

      state.columns.forEach((column, colIndex) => {
        if (!column) {
          return;
        }
        const cell = document.createElement("div");
        cell.className = "sheet-cell";
        cell.tabIndex = -1;
        cell.style.position = "relative";
        cell.style.top = "0";
        cell.style.left = "0";
        cell.style.height = `${rowHeight}px`;
        cell.style.width = `${columnWidth}px`;
        cell.dataset.row = String(rowIndex);
        cell.dataset.col = String(colIndex);
        cell.textContent = getCellValue(row.id, column.id);

        cell.addEventListener("mousedown", (e) => {
          if (e.button !== 0) {
            return;
          }
          if (!editing) {
            e.preventDefault();
          }
          grid.focus({ preventScroll: true });
          selecting = true;
          if (e.shiftKey) {
            setSelection(anchor.row, anchor.col, rowIndex, colIndex, "cell", { render: false });
          } else {
            anchor = { row: rowIndex, col: colIndex };
            setSelection(rowIndex, colIndex, rowIndex, colIndex, "cell", { render: false });
          }
        });

        cell.addEventListener("click", (e) => {
          if (e.shiftKey) {
            return;
          }
          anchor = { row: rowIndex, col: colIndex };
          setSelection(rowIndex, colIndex, rowIndex, colIndex, "cell", { render: false });
        });

        cell.addEventListener("mouseenter", () => {
          if (!selecting) {
            return;
          }
          setSelection(anchor.row, anchor.col, rowIndex, colIndex, "cell", { render: false });
        });

        cell.addEventListener("dblclick", () => {
          anchor = { row: rowIndex, col: colIndex };
          setSelection(rowIndex, colIndex, rowIndex, colIndex, "cell", { render: false });
          openCellEditor(cell, rowIndex, colIndex, row, column);
        });

        rowLine.appendChild(cell);
      });
      rowsLayer.appendChild(rowLine);
      renderedRowCount += 1;
    }
    canvas.appendChild(rowsLayer);
    canvas.style.height = `${rows.length * rowHeight}px`;
    rowStrip.style.height = `${rows.length * rowHeight}px`;
    applySelectionToDom();
    updateSheetCount();
  }

  function render() {
    renderHeaders();
    renderRows();
    updateSheetCount();
  }

  function focusCell(rowIndex, colIndex) {
    const cell = canvas.querySelector(`.sheet-cell[data-row="${rowIndex}"][data-col="${colIndex}"]`);
    if (cell) {
      cell.focus();
    }
  }

  function moveSelection(rowDelta, colDelta, extend = false) {
    const current = activeCell();
    const nextRow = Math.max(0, Math.min(state.rows.length - 1, current.row + rowDelta));
    const nextCol = Math.max(0, Math.min(state.columns.length - 1, current.col + colDelta));
    if (extend) {
      setSelection(anchor.row, anchor.col, nextRow, nextCol, "cell");
    } else {
      anchor = { row: nextRow, col: nextCol };
      setSelection(nextRow, nextCol, nextRow, nextCol, "cell");
    }
    focusCell(nextRow, nextCol);
  }

  function matrixFromSelection() {
    const out = [];
    for (let r = selection.startRow; r <= selection.endRow; r += 1) {
      const row = state.rows[r];
      const rowValues = [];
      for (let c = selection.startCol; c <= selection.endCol; c += 1) {
        const col = state.columns[c];
        rowValues.push(getCellValue(row.id, col.id));
      }
      out.push(rowValues);
    }
    return out;
  }

  async function applyMatrixPaste(startRow, startCol, matrix) {
    pushUndoSnapshot();
    const neededRows = startRow + matrix.length;
    await ensureMinimumRows(neededRows);

    const neededCols = startCol + Math.max(0, ...matrix.map((r) => r.length));
    while (state.columns.length < neededCols) {
      const created = await api("/api/columns", {
        method: "POST",
        body: JSON.stringify({ name: `Column ${state.columns.length + 1}` })
      });
      state.columns.push(created);
    }

    const updates = [];
    matrix.forEach((rowValues, rOff) => {
      rowValues.forEach((value, cOff) => {
        const row = state.rows[startRow + rOff];
        const col = state.columns[startCol + cOff];
        setCellValue(row.id, col.id, value);
        updates.push({ rowId: row.id, columnId: col.id, value });
      });
    });

    if (updates.length) {
      await api("/api/cells/batch", { method: "POST", body: JSON.stringify({ updates }) });
      syncCalendarFromSheet();
    }

    setSelection(startRow, startCol, startRow + matrix.length - 1, startCol + (matrix[0] || []).length - 1, "cell");
  }

  async function deleteSelection() {
    if (selection.mode === "row") {
      pushUndoSnapshot();
      const ids = state.rows.slice(selection.startRow, selection.endRow + 1).map((row) => row.id);
      for (const rowId of ids) {
        await api(`/api/rows/${rowId}`, { method: "DELETE" });
      }
      await loadSheet();
      syncCalendarFromSheet();
      return;
    }

    if (selection.mode === "col") {
      const selectedColumns = state.columns.slice(selection.startCol, selection.endCol + 1);
      const ids = selectedColumns.map((column) => column.id);
      if (ids.length >= state.columns.length) {
        return;
      }
      pushUndoSnapshot();
      for (const columnId of ids) {
        await api(`/api/columns/${columnId}`, { method: "DELETE" });
      }
      await loadSheet();
      syncCalendarFromSheet();
      return;
    }

    const updates = [];
    pushUndoSnapshot();
    for (let r = selection.startRow; r <= selection.endRow; r += 1) {
      for (let c = selection.startCol; c <= selection.endCol; c += 1) {
        const row = state.rows[r];
        const col = state.columns[c];
        setCellValue(row.id, col.id, "");
        updates.push({ rowId: row.id, columnId: col.id, value: "" });
      }
    }

    if (updates.length) {
      await api("/api/cells/batch", { method: "POST", body: JSON.stringify({ updates }) });
      syncCalendarFromSheet();
    }

    render();
  }

  function scheduleAutosave() {
    if (saveTimer) {
      clearTimeout(saveTimer);
    }
    saveTimer = setTimeout(flushAutosave, 250);
  }

  async function flushAutosave() {
    if (!pendingUpdates.size) {
      return;
    }
    const updates = [];
    pendingUpdates.forEach((value) => updates.push(value));
    pendingUpdates.clear();
    await api("/api/cells/batch", { method: "POST", body: JSON.stringify({ updates }) });
    syncCalendarFromSheet();
  }

  async function loadSheet() {
    const data = await api("/api/sheet");
    state = data;
    normalizeSheetState();
    await seedFromCalendarBridgeIfEmpty();

    normalizeSelection();
    render();
    updateUndoButton();
  }

  function bindEvents() {
    const newAddColBtn = addColBtn.cloneNode(true);
    addColBtn.replaceWith(newAddColBtn);

    const newAddTopRowBtn = addTopRowBtn.cloneNode(true);
    addTopRowBtn.replaceWith(newAddTopRowBtn);

    let newAddBottomRowBtn = null;
    if (addBottomRowBtn) {
      newAddBottomRowBtn = addBottomRowBtn.cloneNode(true);
      addBottomRowBtn.replaceWith(newAddBottomRowBtn);
    }

    if (undoBtn) {
      undoBtn.addEventListener("click", async () => {
        await undoLastAction();
      });
    }

    const createRow = async (position) => {
      pushUndoSnapshot();
      const isTop = position === "top";
      const created = await api(isTop ? "/api/rows?position=0" : "/api/rows", { method: "POST" });
      if (isTop) {
        state.rows.unshift(created);
        setSelection(0, 0, 0, 0, "cell");
      } else {
        state.rows.push(created);
        const rowIndex = Math.max(0, state.rows.length - 1);
        setSelection(rowIndex, 0, rowIndex, 0, "cell");
      }
      render();
      syncCalendarFromSheet();
    };

    newAddTopRowBtn.addEventListener("click", async () => {
      await createRow("top");
    });

    if (newAddBottomRowBtn) {
      newAddBottomRowBtn.addEventListener("click", async () => {
        await createRow("bottom");
      });
    }

    newAddColBtn.addEventListener("click", async () => {
      const name = prompt("Column name:", "New Column");
      if (!name || !name.trim()) {
        return;
      }
      pushUndoSnapshot();
      const created = await api("/api/columns", {
        method: "POST",
        body: JSON.stringify({ name: name.trim() })
      });
      state.columns.push(created);
      setSelection(0, state.columns.length - 1, Math.max(0, state.rows.length - 1), state.columns.length - 1, "col");
    });

    scroll.addEventListener("scroll", () => {
      colStrip.scrollLeft = scroll.scrollLeft;
      rowStrip.style.transform = `translateY(${-scroll.scrollTop}px)`;
      ensureRenderedRowCount();
    });

    document.addEventListener("mouseup", () => {
      selecting = false;
    });

    grid.addEventListener("selectstart", (e) => {
      if (!editing) {
        e.preventDefault();
      }
    });

    grid.addEventListener("copy", (e) => {
      const matrix = matrixFromSelection();
      e.preventDefault();
      e.clipboardData.setData("text/plain", matrix.map((row) => row.join("\t")).join("\n"));
    });

    const handlePaste = async (e) => {
      if (typeof currentView !== "undefined" && currentView !== "list") {
        return;
      }
      if (editing) {
        return;
      }
      const text = e.clipboardData.getData("text/plain");
      if (!text) {
        return;
      }
      e.preventDefault();
      const matrix = text
        .replace(/\r/g, "")
        .split("\n")
        .filter((line) => line.length > 0)
        .map((line) => line.split("\t"));
      if (!matrix.length) {
        return;
      }
      const active = activeCell();
      await applyMatrixPaste(active.row, active.col, matrix);
    };

    grid.addEventListener("paste", handlePaste);
    document.addEventListener("paste", handlePaste);

    document.addEventListener("keydown", async (e) => {
      if (typeof currentView !== "undefined" && currentView !== "list") {
        return;
      }
      if (!state.rows.length || !state.columns.length) {
        return;
      }
      const target = e.target;
      const typingContext =
        target &&
        (
          target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable
        );
      if (typingContext && !grid.contains(target)) {
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "c") {
        document.execCommand("copy");
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        await undoLastAction();
        return;
      }

      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        await deleteSelection();
        return;
      }

      if (editing) {
        return;
      }

      if (e.key === "ArrowUp") {
        e.preventDefault();
        moveSelection(-1, 0, e.shiftKey);
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        moveSelection(1, 0, e.shiftKey);
      }
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        moveSelection(0, -1, e.shiftKey);
      }
      if (e.key === "ArrowRight") {
        e.preventDefault();
        moveSelection(0, 1, e.shiftKey);
      }
      if (e.key === "Enter") {
        e.preventDefault();
        moveSelection(1, 0, e.shiftKey);
      }
      if (e.key === "Tab") {
        e.preventDefault();
        moveSelection(0, e.shiftKey ? -1 : 1, false);
      }
    });

    window.addEventListener("calendar:changed", () => {
      if (isApplyingToCalendar || editing) {
        return;
      }
      if (isSyncingFromCalendar) {
        return;
      }
      isSyncingFromCalendar = true;
      replaceSheetFromCalendarRows({ trackUndo: false })
        .then(() => loadSheet())
        .finally(() => {
          isSyncingFromCalendar = false;
        });
    });
  }

  async function init() {
    try {
      await api("/api/sheet");
      mountSheetUi();
      bindEvents();

      renderListView = function () {
        if (isApplyingToCalendar) {
          return;
        }
        loadSheet();
      };

      await loadSheet();
      grid.dataset.sheetBuild = SHEET_BUILD;
    } catch (error) {
      if (baseRenderListView) {
        window.renderListView = baseRenderListView;
        try {
          baseRenderListView();
        } catch (_) {
          // Keep static-host fallback silent.
        }
      }
    }
  }

  init();
})();
