(() => {
  const $ = (selector) => document.querySelector(selector);
  const lanesEl = $("#lane-list");
  const feedEl = $("#transaction-feed");
  const vehicles = [];
  const state = {
    lanes: [], transactions: [], running: true, speed: 1, offline: false,
    socketConnected: false, manualOffline: false, initialized: false, processed: 0, collected: 0, queueCount: 0,
    flagged: 0, averageMillis: 0, queue: [], chart: null, chartGradient: null, timer: null, tick: 0,
    soundEnabled: true, audioContext: null, laneAlerts: new Map()
  };
  const laneNames = ["FASTag VIP", "FASTag Commercial", "FASTag Auto / Car", "Heavy / Exception"];
  const phaseLabels = {
    IDLE: "READY", APPROACHING: "APPROACHING", RFID_SCANNING: "RFID SCAN",
    BANK_HANDSHAKE: "BANK HANDSHAKE", GATE_OPEN: "GATE OPEN", ALARM_LOCKED: "ALARM ACTIVE", EXITED: "CLEARED"
  };
  const fare = { VC04: 70, VC05: 110, VC10: 180, VC20: 260, EMERGENCY: 0 };

  function formatMoney(value) {
    return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(Number(value) || 0);
  }

  function toast(message, error = false) {
    const node = document.createElement("div");
    node.className = `toast${error ? " error" : ""}`;
    node.textContent = message;
    $("#toast-region").append(node);
    window.setTimeout(() => node.remove(), 3200);
  }

  async function api(path, options = {}) {
    const start = performance.now();
    const response = await fetch(path, {
      ...options,
      headers: { "Content-Type": "application/json", ...(options.headers || {}) }
    });
    $("#latency-value").textContent = `${Math.round(performance.now() - start)} ms`;
    if (!response.ok) {
      let detail = `Request failed (${response.status})`;
      try {
        const body = await response.json();
        detail = body.detail || body.message || detail;
      } catch (_) {
        detail = response.statusText || detail;
      }
      throw new Error(detail);
    }
    return response.status === 204 ? null : response.json();
  }

  function post(path, body) {
    return api(path, { method: "POST", ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  }

  function vehicleSvg(vehicleClass) {
    const silhouettes = {
      VC04: `<path class="vehicle-shell" d="M22 7Q32 2 42 7L48 21 51 77 46 99Q32 106 18 99L13 77 16 21Z"/><path class="vehicle-glass" d="m19 26 3-10q10-6 20 0l3 10-3 15H22Zm3 22h20l2 15H20Z"/><path class="vehicle-detail" d="M22 45h20m-17 4v13m14-13v13"/><path class="vehicle-wheel" d="M12 30h5v15h-5zm35 0h5v15h-5zM12 69h5v15h-5zm35 0h5v15h-5z"/>`,
      VC05: `<path class="vehicle-shell" d="M19 5h26q5 0 5 6v61H14V11q0-6 5-6Z"/><path class="vehicle-detail" d="M18 18h28v43H18z"/><path class="vehicle-cargo" d="M17 21h30v38H17z"/><path class="vehicle-shell" d="M15 72h34l3 17-5 12H17l-5-12Z"/><path class="vehicle-glass" d="M20 77h24l3 11H17Z"/><path class="vehicle-detail" d="M17 94h30"/>`,
      VC10: `<path class="vehicle-shell" d="M17 4h30q5 0 5 6v66H12V10q0-6 5-6Z"/><path class="vehicle-cargo" d="M17 12h30v56H17z"/><path class="vehicle-detail" d="M20 17h24v46H20zM23 23h18m-18 7h18m-18 7h18m-18 7h18m-18 7h18"/><path class="vehicle-shell" d="M13 77h38l2 15-6 14H17l-6-14Z"/><path class="vehicle-glass" d="M18 82h28l3 10H15Z"/><path class="vehicle-wheel" d="M8 28h5v14H8zm43 0h5v14h-5zM8 63h5v14H8zm43 0h5v14h-5zM8 89h5v13H8zm43 0h5v13h-5z"/>`,
      VC20: `<path class="vehicle-shell" d="M17 4h30q5 0 5 6v73H12V10q0-6 5-6Z"/><path class="vehicle-cargo" d="M17 11h30v60H17z"/><path class="vehicle-detail" d="M20 17h24v47H20zM23 23h18m-18 8h18m-18 8h18m-18 8h18m-18 8h18"/><path class="vehicle-shell" d="M13 82h38l2 12-6 13H17l-6-13Z"/><path class="vehicle-glass" d="M18 86h28l3 9H15Z"/><path class="vehicle-wheel" d="M8 24h5v14H8zm43 0h5v14h-5zM8 53h5v14H8zm43 0h5v14h-5zM8 84h5v14H8zm43 0h5v14h-5z"/>`,
      EMERGENCY: `<path class="ambulance-shell" d="M19 5h26q5 0 5 6v72H14V11q0-6 5-6Z"/><path class="ambulance-marking" d="M18 13h28v10H18zm0 53h28v8H18z"/><path class="vehicle-glass" d="M20 79h24l3 12H17Z"/><path class="ambulance-cross" d="M29 33h6v7h7v6h-7v7h-6v-7h-7v-6h7z"/><path class="vehicle-wheel" d="M10 28h5v14h-5zm39 0h5v14h-5zM10 60h5v14h-5zm39 0h5v14h-5z"/><path class="ambulance-lightbar" d="M21 7h11v5H21z"/><path class="ambulance-lightbar-blue" d="M33 7h11v5H33z"/>`
    };
    const type = silhouettes[vehicleClass] ? vehicleClass : "VC04";
    return `<svg class="vehicle-svg vehicle-${type.toLowerCase()}" viewBox="0 0 64 112" role="img" aria-label="${type} vehicle"><ellipse class="vehicle-shadow" cx="32" cy="58" rx="25" ry="49"/>${silhouettes[type]}<path class="vehicle-headlight" d="M18 8h5v3h-5zm23 0h5v3h-5z"/></svg>`;
  }

  function laneTemplate(lane, index) {
    const item = document.createElement("div");
    item.className = "lane";
    item.dataset.lane = String(index + 1);
    item.innerHTML = `<span class="lane-number">${index + 1}</span><span class="lane-light"></span>
      <span class="lane-scan"></span><span class="lane-gate"></span>
      <span class="lane-car"></span>
      <button class="lane-override" type="button" aria-label="Manually open lane ${index + 1}">OVERRIDE</button>
      <div class="lane-info"><div class="lane-title">${lane.name || laneNames[index]}</div>
      <div class="lane-phase">READY</div><div class="lane-tag"></div></div>`;
    item.querySelector(".lane-override").addEventListener("click", () => toggleOverride(index));
    return item;
  }

  function renderLanes(lanes) {
    if (!Array.isArray(lanes)) return;
    if (lanesEl.children.length !== 4) {
      lanesEl.replaceChildren(...lanes.map((lane, index) => laneTemplate(lane, index)));
    }
    let active = 0;
    lanes.forEach((lane, index) => {
      const el = lanesEl.children[index];
      if (!el) return;
      const phase = lane.phase || "IDLE";
      const status = lane.tagStatus || "";
      const dangerous = phase === "ALARM_LOCKED" || status === "BLACKLISTED" || status === "LOW_BALANCE";
      const open = Boolean(lane.gateOpen);
      const hasVehicle = Boolean(lane.rfidTag);
      if (phase !== "IDLE" && phase !== "EXITED") active++;
      el.className = `lane${hasVehicle ? " has-vehicle" : ""}${phase === "RFID_SCANNING" ? " scanning" : ""}${phase === "BANK_HANDSHAKE" ? " handshake" : ""}${open ? " gate-open" : ""}${phase === "ALARM_LOCKED" ? " phase-danger" : ""}${status === "BLACKLISTED" ? " risk-red" : status === "LOW_BALANCE" ? " risk-amber" : ""}${open ? " phase-open" : ""}${hasVehicle && phase !== "IDLE" ? " vehicle-moving" : ""}${["VC10", "VC20"].includes(lane.vehicleClass) ? " heavy" : ""}${lane.vehicleClass === "EMERGENCY" ? " emergency" : ""}`;
      const signature = lane.rfidTag && (status === "BLACKLISTED" || status === "LOW_BALANCE" || phase === "ALARM_LOCKED")
        ? `${lane.rfidTag}:${status || phase}`
        : "";
      if (signature && state.laneAlerts.get(lane.laneId) !== signature) {
        const reason = status === "BLACKLISTED" ? "BLACKLISTED TAG" : status === "LOW_BALANCE" ? "LOW BALANCE" : "LANE ALARM";
        toast(`${reason} · Lane ${lane.laneId} · ${lane.licensePlate || lane.rfidTag}`, true);
        state.laneAlerts.set(lane.laneId, signature);
      } else if (!signature) {
        state.laneAlerts.delete(lane.laneId);
      }
      const car = el.querySelector(".lane-car");
      const vehicleType = lane.vehicleClass || "VC04";
      if (car.dataset.vehicleClass !== vehicleType) {
        car.innerHTML = vehicleSvg(vehicleType);
        car.dataset.vehicleClass = vehicleType;
      }
      const light = el.querySelector(".lane-light");
      light.className = `lane-light${dangerous ? " danger" : ["RFID_SCANNING", "BANK_HANDSHAKE"].includes(phase) ? " warning" : ""}`;
      el.querySelector(".lane-phase").textContent = lane.message || phaseLabels[phase] || phase;
      el.querySelector(".lane-tag").textContent = lane.licensePlate || lane.rfidTag || "";
      const override = el.querySelector(".lane-override");
      override.textContent = lane.manualOverride ? (open ? "OPEN" : "LOCKED") : "OVERRIDE";
      override.setAttribute("aria-label", `${open ? "Close" : "Open"} lane ${index + 1}`);
    });
    $(".road-scene").classList.toggle("simulation-active", state.running);
    $("#active-lane-count").textContent = active;
    $("#queue-count").innerHTML = `QUEUE <b>${state.offline ? state.queue.length : state.queueCount}</b>`;
  }

  function cleanFeed() {
    const empty = feedEl.querySelector(".empty-feed");
    if (empty) empty.remove();
  }

  function renderTransaction(transaction, prepend = true) {
    cleanFeed();
    const row = document.createElement("div");
    row.className = "transaction-row";
    const amount = Number(transaction.amount || 0);
    const status = String(transaction.status || "SUCCESS").toLowerCase();
    const className = String(transaction.vehicleClass || "VC04").replace("VC", "VC ");
    const time = transaction.occurredAt ? new Date(transaction.occurredAt) : new Date();
    const statusLabel = status === "network_timeout" ? "TIMEOUT" : status.replaceAll("_", " ");
    row.innerHTML = `<div class="vehicle-cell"><div class="plate">${escapeHtml(transaction.licensePlate || "DEMO VEHICLE")}</div><div class="tag">${escapeHtml(transaction.rfidTag || "OFFLINE TAG")} · ${time.toLocaleTimeString("en-IN", { hour12: false })}</div></div>
      <div class="class-cell">${escapeHtml(className)}</div><div class="amount-cell${amount > 0 ? " success" : ""}">${amount ? `−₹${formatMoney(amount)}` : "₹0"}</div>
      <div><span class="status-badge status-${escapeHtml(status)}">${escapeHtml(statusLabel)}</span></div>`;
    if (prepend) feedEl.prepend(row);
    else feedEl.append(row);
    pushChart(amount, status);
    if (prepend) playChime(status);
    while (feedEl.querySelectorAll(".transaction-row").length > 100) feedEl.lastElementChild.remove();
    state.transactions.unshift(transaction);
    if (state.transactions.length > 100) state.transactions.pop();
    $("#feed-count").textContent = state.transactions.length;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
  }

  function updateDashboard(data = {}) {
    state.running = data.running ?? state.running;
    if (Number.isFinite(data.speed)) state.speed = data.speed;
    $("#total-collected").textContent = `₹${formatMoney(data.tollCollected ?? state.collected)}`;
    $("#vehicles-processed").textContent = formatMoney(data.vehiclesProcessed ?? state.processed);
    $("#avg-time").textContent = ((Number(data.averageTransactionMillis ?? state.averageMillis) || 0) / 1000).toFixed(2);
    $("#flagged-count").textContent = formatMoney(data.flaggedCount ?? state.flagged);
    const used = Number(data.heapUsedBytes || 0);
    const max = Number(data.heapMaxBytes || 0);
    $("#heap-value").innerHTML = `${max ? (used / 1048576).toFixed(0) : "—"} <small>MB</small>`;
    $("#heap-meter").style.width = `${max ? Math.min(100, used / max * 100) : 0}%`;
    $("#thread-value").textContent = data.activeThreads ?? "—";
    $("#run-label").textContent = state.running ? "Pause simulation" : "Start simulation";
    $("#run-icon").textContent = state.running ? "Ⅱ" : "▶";
    $("#sim-status").textContent = state.running ? "SIMULATION LIVE" : "SIMULATION PAUSED";
    $(".road-scene").classList.toggle("simulation-active", state.running);
    document.querySelectorAll(".speed-button").forEach((button) => {
      button.classList.toggle("active", Number(button.dataset.speed) === state.speed);
    });
  }

  function initChart() {
    if (!window.Chart) return;
    const context = $("#throughput-chart").getContext("2d");
    state.chartGradient = context.createLinearGradient(0, 0, 0, 100);
    state.chartGradient.addColorStop(0, "rgba(58, 210, 165, .34)");
    state.chartGradient.addColorStop(1, "rgba(58, 210, 165, 0)");
    state.chart = new Chart(context, {
      type: "line",
      data: { labels: Array(18).fill(""), datasets: [{ data: Array(18).fill(0), borderColor: "#4ee2a5", backgroundColor: state.chartGradient, fill: true, tension: .4, borderWidth: 2, pointRadius: 0, pointHoverRadius: 3 }] },
      options: { responsive: true, maintainAspectRatio: false, animation: { duration: 250 }, plugins: { legend: { display: false }, tooltip: { enabled: false } }, scales: { x: { display: false }, y: { display: false, beginAtZero: true } } }
    });
  }

  function pushChart(value, status = "SUCCESS") {
    if (!state.chart) return;
    const data = state.chart.data.datasets[0].data;
    const sample = Math.max(0, Number(value) || 0);
    data.push(sample);
    data.shift();
    const rejected = ["rejected", "low_balance", "network_timeout"].includes(status);
    const context = $("#throughput-chart").getContext("2d");
    const gradient = context.createLinearGradient(0, 0, 0, 100);
    gradient.addColorStop(0, rejected ? "rgba(248, 91, 105, .38)" : "rgba(49, 225, 160, .38)");
    gradient.addColorStop(.58, rejected ? "rgba(248, 91, 105, .12)" : "rgba(49, 225, 160, .12)");
    gradient.addColorStop(1, "rgba(49, 225, 160, 0)");
    state.chartGradient = gradient;
    state.chart.data.datasets[0].backgroundColor = gradient;
    state.chart.data.datasets[0].borderColor = rejected ? "#ff7784" : "#4ee2a5";
    state.chart.update("none");
  }

  function playChime(status) {
    if (!state.soundEnabled) return;
    const outcome = String(status).toUpperCase();
    if (outcome !== "SUCCESS" && !["REJECTED", "LOW_BALANCE", "NETWORK_TIMEOUT"].includes(outcome)) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!state.audioContext) state.audioContext = new AudioContextClass();
    const audio = state.audioContext;
    const play = () => {
      if (audio.state !== "running") return;
      const now = audio.currentTime;
      const alert = outcome !== "SUCCESS";
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = alert ? "triangle" : "sine";
      oscillator.frequency.setValueAtTime(alert ? 145 : 740, now);
      if (!alert) oscillator.frequency.exponentialRampToValueAtTime(1040, now + .11);
      gain.gain.setValueAtTime(.0001, now);
      gain.gain.exponentialRampToValueAtTime(alert ? .055 : .035, now + .025);
      gain.gain.exponentialRampToValueAtTime(.0001, now + (alert ? .34 : .2));
      oscillator.connect(gain);
      gain.connect(audio.destination);
      oscillator.start(now);
      oscillator.stop(now + (alert ? .36 : .22));
      if (alert) {
        const second = audio.createOscillator();
        const secondGain = audio.createGain();
        second.type = "triangle";
        second.frequency.value = 115;
        secondGain.gain.setValueAtTime(.0001, now + .16);
        secondGain.gain.exponentialRampToValueAtTime(.045, now + .19);
        secondGain.gain.exponentialRampToValueAtTime(.0001, now + .43);
        second.connect(secondGain);
        secondGain.connect(audio.destination);
        second.start(now + .16);
        second.stop(now + .45);
      }
    };
    if (audio.state === "suspended") audio.resume().then(play).catch((error) => console.warn("Audio resume was blocked", error));
    else play();
  }

  function unlockAudio() {
    if (!state.soundEnabled) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!state.audioContext) state.audioContext = new AudioContextClass();
    if (state.audioContext.state === "suspended") {
      state.audioContext.resume().catch((error) => console.warn("Audio resume was blocked", error));
    }
  }

  async function loadInitial() {
    try {
      const [health, dashboard, lanes, transactions, registry] = await Promise.all([
        api("/api/health"), api("/api/dashboard"), api("/api/lanes"),
        api("/api/transactions"), api("/api/vehicles")
      ]);
      $("#api-dot").className = "status-dot online";
      $("#api-label").textContent = health.api;
      state.lanes = lanes;
      state.transactions = [];
      state.queue = [];
      feedEl.replaceChildren();
      renderLanes(lanes);
      transactions.slice().reverse().forEach((transaction) => renderTransaction(transaction, false));
      updateDashboard(dashboard);
      vehicles.push(...registry);
      renderVehicleOptions();
      refreshWallet();
      state.initialized = true;
      if (!state.stompClient) connectSocket();
      if (state.manualOffline) setOffline(true);
    } catch (error) {
      $("#api-dot").className = "status-dot offline";
      $("#api-label").textContent = "OFFLINE";
      setOffline(true);
      toast(`API unavailable — running browser simulation (${error.message})`, true);
      if (!state.stompClient && !state.manualOffline) connectSocket();
    }
  }

  function connectSocket() {
    if (!window.StompJs || state.manualOffline) {
      setOffline(true);
      return;
    }
    const secure = window.location.protocol === "https:";
    const client = new StompJs.Client({
      brokerURL: `${secure ? "wss" : "ws"}://${window.location.host}/ws/simulation`,
      reconnectDelay: 2500,
      heartbeatIncoming: 10000,
      heartbeatOutgoing: 10000,
      onConnect: async () => {
        state.socketConnected = true;
        if (!state.manualOffline) {
          $("#api-label").textContent = "200 OK";
          setOffline(false);
        }
        if (!state.initialized) await loadInitial();
        client.subscribe("/topic/simulation", (message) => {
          try {
            const event = JSON.parse(message.body);
            if (event.lanes) {
              state.lanes = event.lanes;
              state.queueCount = Number(event.queueSize || 0);
              renderLanes(event.lanes);
            }
            if (event.transaction) {
              const vehicle = vehicles.find((item) => item.rfidTag === event.transaction.rfidTag);
              if (vehicle && Number(event.transaction.amount) > 0) vehicle.balance = Math.max(0, Number(vehicle.balance) - Number(event.transaction.amount));
              renderTransaction(event.transaction);
              refreshWallet();
            }
            if (event.dashboard) updateDashboard(event.dashboard);
            else if (event.running !== undefined) updateDashboard({ running: event.running, speed: event.speed });
          } catch (error) {
            console.error("Invalid simulation event", error);
          }
        });
      },
      onWebSocketClose: () => {
        state.socketConnected = false;
        if (!state.manualOffline) setOffline(true);
      },
      onStompError: () => {
        state.socketConnected = false;
        if (!state.manualOffline) setOffline(true);
      }
    });
    client.activate();
    state.stompClient = client;
  }

  function setOffline(enabled) {
    state.offline = enabled;
    $("#offline-switch").checked = state.manualOffline;
    $("#api-dot").className = `status-dot${state.socketConnected ? " online" : " offline"}`;
    if (enabled && !state.timer) {
      $("#scenario-note").textContent = "Browser simulation active · backend remains available";
      state.timer = window.setInterval(offlineTick, Math.max(450, 1500 / state.speed));
    } else if (!enabled && state.timer) {
      window.clearInterval(state.timer);
      state.timer = null;
      $("#scenario-note").textContent = "Select a scenario to inject it into the live lanes";
    }
    if (enabled && !state.socketConnected) $("#api-label").textContent = "FALLBACK";
  }

  function renderVehicleOptions() {
    const select = $("#wallet-vehicle");
    select.replaceChildren();
    vehicles.forEach((vehicle) => {
      const option = document.createElement("option");
      option.value = vehicle.rfidTag;
      option.textContent = `${vehicle.licensePlate} · ${vehicle.rfidTag.slice(-5)}`;
      select.append(option);
    });
    select.addEventListener("change", refreshWallet);
  }

  function selectedVehicle() {
    return vehicles.find((vehicle) => vehicle.rfidTag === $("#wallet-vehicle").value);
  }

  function refreshWallet() {
    const vehicle = selectedVehicle();
    if (!vehicle) return;
    $("#wallet-balance").textContent = `₹${formatMoney(vehicle.balance)}`;
    const status = $("#wallet-status");
    status.textContent = vehicle.tagStatus.replaceAll("_", " ");
    status.className = `tag-state${vehicle.tagStatus === "LOW_BALANCE" ? " low" : vehicle.tagStatus === "BLACKLISTED" ? " blacklisted" : ""}`;
  }

  async function toggleOverride(index) {
    const lane = state.lanes[index];
    const open = !lane?.gateOpen;
    try {
      if (!state.offline) state.lanes[index] = await post(`/api/lanes/${index + 1}/override`, { open });
      else {
        state.lanes[index] = { ...lane, gateOpen: open, manualOverride: true, phase: open ? "GATE_OPEN" : "ALARM_LOCKED", message: open ? "MANUAL OVERRIDE — GATE OPEN" : "MANUAL LOCK — GATE CLOSED" };
        if (open && lane?.rfidTag) addOfflineTransaction(lane, "OVERRIDDEN", 0);
      }
      renderLanes(state.lanes);
      toast(`Lane ${index + 1} manual override ${open ? "opened" : "locked"}`);
    } catch (error) { toast(error.message, true); }
  }

  function offlineTick() {
    if (!state.offline || !state.running) return;
    state.tick++;
    let lane = state.lanes.find((item) => item.phase === "IDLE" || item.phase === "EXITED");
    if (lane && (state.queue.length || Math.random() < .72)) {
      let vehicle = state.queue.shift();
      if (!vehicle) vehicle = vehicles[Math.floor(Math.random() * vehicles.length)];
      if (!vehicle) return;
      lane = { ...lane, phase: "APPROACHING", rfidTag: vehicle.rfidTag, licensePlate: vehicle.licensePlate, vehicleClass: vehicle.vehicleClass, tagStatus: vehicle.tagStatus, message: "Vehicle approaching", gateOpen: false, forcedStatus: vehicle.forcedStatus };
      state.lanes[lane.laneId - 1] = lane;
    } else if (lane) {
      const busy = state.lanes.find((item) => item.rfidTag && item.phase !== "EXITED" && item.phase !== "IDLE");
      if (!busy) { renderLanes(state.lanes); return; }
      lane = busy;
    }
    const busyLanes = state.lanes.filter((item) => item.rfidTag && !["IDLE", "EXITED"].includes(item.phase));
    busyLanes.forEach((current) => {
      const next = { ...current };
      if (next.phase === "APPROACHING") {
        next.phase = "RFID_SCANNING";
        next.message = "RFID tag detected";
      } else if (next.phase === "RFID_SCANNING") {
        next.phase = "BANK_HANDSHAKE";
        next.message = "Secure bank handshake";
      } else if (next.phase === "BANK_HANDSHAKE") {
        const vehicle = vehicles.find((item) => item.rfidTag === next.rfidTag);
        const status = next.forcedStatus || (vehicle?.tagStatus === "BLACKLISTED" ? "REJECTED" : vehicle?.tagStatus === "LOW_BALANCE" ? "LOW_BALANCE" : vehicle?.tagStatus === "EMERGENCY" ? "EMERGENCY" : "SUCCESS");
        const charge = status === "SUCCESS" && vehicle ? fare[vehicle.vehicleClass] || 70 : 0;
        if (status === "SUCCESS" && vehicle) vehicle.balance = Math.max(0, Number(vehicle.balance) - charge);
        addOfflineTransaction(next, status, charge);
        next.phase = ["SUCCESS", "EMERGENCY"].includes(status) ? "GATE_OPEN" : "ALARM_LOCKED";
        next.gateOpen = next.phase === "GATE_OPEN";
        next.message = status === "SUCCESS" ? `₹${charge} deducted — gate open` : status === "EMERGENCY" ? "Emergency passage — no charge" : status === "LOW_BALANCE" ? "LOW BALANCE — recharge required" : status === "REJECTED" ? "BLACKLISTED TAG — barrier locked" : "BANK TIMEOUT — retry required";
      } else if (next.phase === "GATE_OPEN" || next.phase === "ALARM_LOCKED") {
        next.phase = "EXITED";
        next.gateOpen = false;
        next.message = "Vehicle cleared";
      }
      state.lanes[next.laneId - 1] = next;
    });
    renderLanes(state.lanes);
    updateDashboard({ running: state.running, speed: state.speed, vehiclesProcessed: state.processed, tollCollected: state.collected, flaggedCount: state.flagged, averageTransactionMillis: state.averageMillis, activeThreads: 8, heapUsedBytes: 96 * 1048576, heapMaxBytes: 512 * 1048576 });
  }

  function addOfflineTransaction(lane, status, amount) {
    const transaction = {
      id: `offline-${Date.now()}-${Math.random()}`, occurredAt: new Date().toISOString(),
      laneId: lane.laneId, rfidTag: lane.rfidTag, licensePlate: lane.licensePlate,
      vehicleClass: lane.vehicleClass || "VC04", amount, status,
      processingMillis: Math.round(200 + Math.random() * 400)
    };
    renderTransaction(transaction);
    state.processed++;
    state.collected += amount;
    if (["REJECTED", "LOW_BALANCE", "NETWORK_TIMEOUT"].includes(status)) state.flagged++;
    state.averageMillis = state.averageMillis ? (state.averageMillis * (state.processed - 1) + transaction.processingMillis) / state.processed : transaction.processingMillis;
    refreshWallet();
  }

  async function startPause() {
    const target = !state.running;
    try {
      if (!state.offline) await post("/api/simulation/toggle", { running: target });
      state.running = target;
      updateDashboard({ running: target });
      if (state.offline && !state.timer) setOffline(true);
      toast(target ? "Simulation resumed" : "Simulation paused");
    } catch (error) { toast(error.message, true); }
  }

  async function setSpeed(multiplier) {
    try {
      if (!state.offline) await post(`/api/simulation/speed/${multiplier}`);
      state.speed = multiplier;
      updateDashboard({ speed: multiplier });
      if (state.timer) {
        clearInterval(state.timer);
        state.timer = setInterval(offlineTick, Math.max(450, 1500 / multiplier));
      }
      toast(`Simulation speed set to ${multiplier}×`);
    } catch (error) { toast(error.message, true); }
  }

  async function spawnVehicle(vehicle) {
    try {
      if (!state.offline) {
        const response = await post("/api/simulation/spawn", vehicle ? { rfidTag: vehicle.rfidTag } : {});
        toast(`Vehicle ${response.licensePlate} queued for passage`);
      } else {
        const selected = vehicle || vehicles[Math.floor(Math.random() * vehicles.length)];
        if (!selected) return;
        state.queue.push(selected);
        renderLanes(state.lanes);
        toast(`Vehicle ${selected.licensePlate} queued in browser simulation`);
      }
    } catch (error) { toast(error.message, true); }
  }

  async function runScenario(preset) {
    const labels = { rush_hour: "Rush hour traffic queued", blacklisted_truck: "Blacklisted truck injected", network_timeout: "Bank timeout injected", vip_convoy: "VIP convoy queued" };
    try {
      if (!state.offline) {
        const result = await post(`/api/simulation/scenario/${preset}`);
        toast(`${labels[preset]} · ${result.queued} vehicles`);
      } else {
        if (preset === "rush_hour" || preset === "vip_convoy") {
          const count = preset === "rush_hour" ? 20 : 8;
          const active = vehicles.filter((vehicle) => vehicle.tagStatus === "ACTIVE");
          for (let i = 0; i < count && active.length; i++) state.queue.push(active[i % active.length]);
        } else {
          const vehicle = preset === "blacklisted_truck"
            ? vehicles.find((item) => item.tagStatus === "BLACKLISTED")
            : vehicles.find((item) => item.tagStatus === "ACTIVE");
          if (vehicle) state.queue.push(preset === "network_timeout" ? { ...vehicle, forcedStatus: "NETWORK_TIMEOUT" } : vehicle);
          if (preset === "network_timeout") {
            const queued = state.queue[state.queue.length - 1];
            queued.forcedStatus = "NETWORK_TIMEOUT";
          }
        }
        renderLanes(state.lanes);
        toast(`${labels[preset]} · browser simulation`);
      }
    } catch (error) { toast(error.message, true); }
  }

  async function recharge(amount) {
    const vehicle = selectedVehicle();
    if (!vehicle) { toast("Select a vehicle first", true); return; }
    try {
      if (!state.offline) {
        const result = await post(`/api/vehicles/${encodeURIComponent(vehicle.rfidTag)}/recharge`, { amount });
        vehicle.balance = result.balance;
        vehicle.tagStatus = result.tagStatus;
      } else {
        if (vehicle.tagStatus === "BLACKLISTED" || vehicle.tagStatus === "EMERGENCY") {
          toast("This tag cannot be recharged", true);
          return;
        }
        vehicle.balance = Number(vehicle.balance) + amount;
        if (vehicle.balance >= 50) vehicle.tagStatus = "ACTIVE";
      }
      refreshWallet();
      toast(`₹${formatMoney(amount)} added to ${vehicle.licensePlate} wallet`);
    } catch (error) { toast(error.message, true); }
  }

  function updateClock() {
    const now = new Date();
    $("#clock").textContent = now.toLocaleTimeString("en-IN", { hour12: false, timeZone: "Asia/Kolkata" });
    $("#clock-date").textContent = now.toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "Asia/Kolkata" }).toUpperCase();
  }

  $("#run-toggle").addEventListener("click", startPause);
  $("#sound-toggle").addEventListener("click", () => {
    state.soundEnabled = !state.soundEnabled;
    const button = $("#sound-toggle");
    button.setAttribute("aria-pressed", String(state.soundEnabled));
    button.setAttribute("aria-label", `Turn sound ${state.soundEnabled ? "off" : "on"}`);
    button.classList.toggle("sound-muted", !state.soundEnabled);
    $("#sound-label").textContent = `Sound: ${state.soundEnabled ? "ON" : "OFF"}`;
    if (state.soundEnabled) unlockAudio();
    toast(`Chimes ${state.soundEnabled ? "enabled" : "muted"}`);
  });
  document.addEventListener("pointerdown", unlockAudio, { once: true });
  document.querySelectorAll(".speed-button").forEach((button) => button.addEventListener("click", () => setSpeed(Number(button.dataset.speed))));
  $("#spawn-button").addEventListener("click", () => spawnVehicle());
  $("#bulk-button").addEventListener("click", () => runScenario("rush_hour"));
  document.querySelectorAll(".scenario-chip").forEach((button) => button.addEventListener("click", () => runScenario(button.dataset.scenario)));
  document.querySelectorAll("[data-recharge]").forEach((button) => button.addEventListener("click", () => recharge(Number(button.dataset.recharge))));
  $("#offline-switch").addEventListener("change", (event) => {
    state.manualOffline = event.target.checked;
    if (state.manualOffline) {
      if (state.stompClient) state.stompClient.deactivate();
      state.socketConnected = false;
      setOffline(true);
      toast("Browser demo mode enabled");
    } else {
      state.manualOffline = false;
      if (state.stompClient) {
        $("#api-label").textContent = "CONNECTING";
        state.stompClient.deactivate().then(() => state.stompClient.activate()).catch((error) => {
          console.error("Could not reconnect the simulation stream", error);
          setOffline(true);
          toast("WebSocket reconnect failed; browser fallback remains active", true);
        });
      }
      else connectSocket();
      if (state.socketConnected) setOffline(false);
      toast("Connecting to live Spring Boot simulation");
    }
  });

  initChart();
  updateClock();
  window.setInterval(updateClock, 1000);
  state.lanes = laneNames.map((name, index) => ({ laneId: index + 1, name, phase: "IDLE", gateOpen: false, manualOverride: false }));
  renderLanes(state.lanes);
  loadInitial();
})();
