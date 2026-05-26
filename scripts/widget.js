(function () {
  "use strict";

  var DEFAULT_STATE = {
    value: "--",
    unit: "C",
    name: "Select sensor in iCUE",
    status: "Waiting for iCUE",
    percent: 0,
    color: "#38d982"
  };

  var elements = {};
  var sensorApi = null;
  var sensorPlugin = null;
  var refreshTimer = null;
  var lastSensorId = null;
  var autoSensorId = null;
  var lastUnitsBySensor = {};
  var connectedSignalsPlugin = null;
  var mediaViewer = null;

  var DEFAULT_BAR_COLORS = {
    cool: "#276cff",
    low: "#00c7ff",
    mild: "#18d6a3",
    normal: "#42e26f",
    warm: "#f8df39",
    hot: "#ff9d23",
    critical: "#ff3b30"
  };

  function ready(callback) {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", callback, { once: true });
      return;
    }

    callback();
  }

  function captureElements() {
    elements.value = document.getElementById("temperature-value");
    elements.unit = document.getElementById("temperature-unit");
    elements.name = document.getElementById("sensor-name");
    elements.state = document.getElementById("sensor-state");
    elements.ring = document.getElementById("temperature-ring");
    elements.ringSegments = document.querySelectorAll(".ring-segment");
    elements.mediaFrame = document.querySelector(".media-frame");
    elements.centerMedia = document.getElementById("center-media");

    var ViewerClass = window.MediaViewer || (typeof MediaViewer !== "undefined" ? MediaViewer : null);
    if (elements.centerMedia && ViewerClass) {
      mediaViewer = new ViewerClass({
        container: elements.centerMedia
      });
    }
  }

  function render(state) {
    var next = Object.assign({}, DEFAULT_STATE, state || {});
    var progress = Math.max(0, Math.min(100, parseFloat(next.percent) || 0));
    elements.value.textContent = next.value;
    elements.unit.textContent = next.unit || "C";
    if (elements.name) {
      elements.name.textContent = next.name || "Temperature Sensor";
    }
    if (elements.state) {
      elements.state.textContent = next.status || "";
    }
    applyBarColors(getBarColors());
    document.documentElement.style.setProperty("--gauge-progress", String(progress));
    document.documentElement.style.setProperty("--ring-color", next.color);
    renderRingProgress(progress);
    applyCenterGif();
  }

  function renderRingProgress(progress) {
    var segments = elements.ringSegments || [];
    for (var index = 0; index < segments.length; index += 1) {
      var segment = segments[index];
      var start = parseFloat(segment.getAttribute("data-start")) || 0;
      var end = parseFloat(segment.getAttribute("data-end")) || start;
      var visible = Math.max(0, Math.min(progress, end) - start);

      segment.style.strokeDasharray = visible + " " + (100 - visible);
      segment.style.strokeDashoffset = String(-start);
    }
  }

  function getSensorPlugin() {
    if (!window.plugins) {
      return null;
    }

    return window.plugins.Sensorsdataprovider ||
      window.plugins.SensorsDataProvider ||
      window.plugins.sensorsdataprovider ||
      window.plugins.Sensors ||
      null;
  }

  function settingValueToSensorId(value) {
    if (typeof value === "string" && value) {
      return value;
    }

    if (value && typeof value === "object") {
      return value.id ||
        value.sensorId ||
        value.value ||
        value.key ||
        null;
    }

    return null;
  }

  function getConfiguredSensorId() {
    var value = settingValueToSensorId(window.temperatureSensorId);
    if (value) {
      return value;
    }

    if (typeof temperatureSensorId !== "undefined") {
      value = settingValueToSensorId(temperatureSensorId);
      if (value) {
        return value;
      }
    }

    value = settingValueToSensorId(window.sensorId);
    if (value) {
      return value;
    }

    if (typeof sensorId !== "undefined") {
      value = settingValueToSensorId(sensorId);
      if (value) {
        return value;
      }
    }

    return null;
  }

  function normalizeSensorIds(value) {
    if (Array.isArray(value)) {
      return value.filter(Boolean);
    }

    if (typeof value === "string") {
      try {
        var parsed = JSON.parse(value);
        if (Array.isArray(parsed)) {
          return parsed.filter(Boolean);
        }

        if (typeof parsed === "string" && parsed) {
          return [parsed];
        }
      } catch (error) {
        return value.split(",").map(function (item) {
          return item.trim();
        }).filter(Boolean);
      }

      return value.split(",").map(function (item) {
        return item.trim();
      }).filter(Boolean);
    }

    if (value && typeof value.length === "number") {
      return Array.prototype.slice.call(value).filter(Boolean);
    }

    return [];
  }

  function getNumberSetting(windowValue, directValue, fallback) {
    var value = windowValue;
    if (directValue !== undefined && directValue !== null && directValue !== "") {
      value = directValue;
    }

    var parsed = typeof value === "number" ? value : parseFloat(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function getTemperatureRange() {
    var directMin;
    var directMax;

    if (typeof minTemperature !== "undefined") {
      directMin = minTemperature;
    }

    if (typeof maxTemperature !== "undefined") {
      directMax = maxTemperature;
    }

    var min = getNumberSetting(window.minTemperature, directMin, 20);
    var max = getNumberSetting(window.maxTemperature, directMax, 100);

    if (max <= min) {
      max = min + 1;
    }

    return {
      min: min,
      max: max
    };
  }

  function getGlobalSetting(name) {
    if (Object.prototype.hasOwnProperty.call(window, name)) {
      return window[name];
    }

    if (name === "coolBarColor" && typeof coolBarColor !== "undefined") {
      return coolBarColor;
    }

    if (name === "lowBarColor" && typeof lowBarColor !== "undefined") {
      return lowBarColor;
    }

    if (name === "mildBarColor" && typeof mildBarColor !== "undefined") {
      return mildBarColor;
    }

    if (name === "normalBarColor" && typeof normalBarColor !== "undefined") {
      return normalBarColor;
    }

    if (name === "warmBarColor" && typeof warmBarColor !== "undefined") {
      return warmBarColor;
    }

    if (name === "hotBarColor" && typeof hotBarColor !== "undefined") {
      return hotBarColor;
    }

    if (name === "criticalBarColor" && typeof criticalBarColor !== "undefined") {
      return criticalBarColor;
    }

    return undefined;
  }

  function normalizeColor(value, fallback) {
    if (typeof value !== "string") {
      return fallback;
    }

    var color = value.trim();
    if (color.charAt(0) === "'" && color.charAt(color.length - 1) === "'") {
      color = color.slice(1, -1);
    }

    if (color.charAt(0) !== "#") {
      color = "#" + color;
    }

    if (/^#[0-9a-fA-F]{3}$/.test(color)) {
      color = "#" +
        color.charAt(1) + color.charAt(1) +
        color.charAt(2) + color.charAt(2) +
        color.charAt(3) + color.charAt(3);
    }

    if (!/^#[0-9a-fA-F]{6}$/.test(color)) {
      return fallback;
    }

    return color.toLowerCase();
  }

  function getBarColors() {
    return {
      cool: normalizeColor(getGlobalSetting("coolBarColor"), DEFAULT_BAR_COLORS.cool),
      low: normalizeColor(getGlobalSetting("lowBarColor"), DEFAULT_BAR_COLORS.low),
      mild: normalizeColor(getGlobalSetting("mildBarColor"), DEFAULT_BAR_COLORS.mild),
      normal: normalizeColor(getGlobalSetting("normalBarColor"), DEFAULT_BAR_COLORS.normal),
      warm: normalizeColor(getGlobalSetting("warmBarColor"), DEFAULT_BAR_COLORS.warm),
      hot: normalizeColor(getGlobalSetting("hotBarColor"), DEFAULT_BAR_COLORS.hot),
      critical: normalizeColor(getGlobalSetting("criticalBarColor"), DEFAULT_BAR_COLORS.critical)
    };
  }

  function applyBarColors(colors) {
    document.documentElement.style.setProperty("--ring-blue", colors.cool);
    document.documentElement.style.setProperty("--ring-cyan", colors.low);
    document.documentElement.style.setProperty("--ring-teal", colors.mild);
    document.documentElement.style.setProperty("--ring-green", colors.normal);
    document.documentElement.style.setProperty("--ring-yellow", colors.warm);
    document.documentElement.style.setProperty("--ring-orange", colors.hot);
    document.documentElement.style.setProperty("--ring-red", colors.critical);
  }

  function getCenterGifSetting() {
    if (window.centerGif && window.centerGif.pathToAsset) {
      return window.centerGif;
    }

    if (typeof centerGif !== "undefined" && centerGif && centerGif.pathToAsset) {
      return centerGif;
    }

    return null;
  }

  function mediaNumber(value, fallback) {
    var parsed = typeof value === "number" ? value : parseFloat(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function applyCenterGif() {
    if (!elements.centerMedia || !elements.mediaFrame || !mediaViewer) {
      return;
    }

    var media = getCenterGifSetting();
    if (!media || !media.pathToAsset) {
      mediaViewer.clear();
      elements.mediaFrame.classList.remove("has-media");
      return;
    }

    mediaViewer.loadMedia({
      path: media.pathToAsset,
      baseWidth: mediaNumber(media.baseWidth || media.baseSizeX, 100),
      baseHeight: mediaNumber(media.baseHeight || media.baseSizeY, 100),
      scale: mediaNumber(media.scale, 1),
      positionX: mediaNumber(media.positionX, 0),
      positionY: mediaNumber(media.positionY, 0),
      angle: mediaNumber(media.angle, 0)
    });
    elements.mediaFrame.classList.add("has-media");
  }

  function hasSignal(signal) {
    return signal && typeof signal.connect === "function";
  }

  function connectSignal(signal, handler) {
    if (!hasSignal(signal)) {
      return false;
    }

    signal.connect(handler);
    return true;
  }

  function normalizeConnected(value) {
    if (value === undefined || value === null) {
      return true;
    }

    if (typeof value === "boolean") {
      return value;
    }

    if (typeof value === "string") {
      return value.toLowerCase() === "true" || value.toLowerCase() === "connected";
    }

    return Boolean(value);
  }

  function initSensorApi() {
    sensorPlugin = getSensorPlugin();
    if (!sensorPlugin || !window.SimpleSensorApiWrapper) {
      sensorApi = null;
      return false;
    }

    if (!sensorApi || sensorApi.plugin !== sensorPlugin) {
      sensorApi = new window.SimpleSensorApiWrapper(sensorPlugin);
      connectPluginSignals();
    }

    return true;
  }

  function formatValue(value) {
    var parsed = typeof value === "number" ? value : parseFloat(value);
    if (!Number.isFinite(parsed)) {
      return null;
    }

    return parsed;
  }

  function scalePercent(value, unit) {
    var normalizedUnit = String(unit || "C").toUpperCase();
    var range = getTemperatureRange();
    var celsius = value;

    if (normalizedUnit === "F" || normalizedUnit === "FAHRENHEIT") {
      celsius = (value - 32) * 5 / 9;
    } else if (normalizedUnit !== "C" && normalizedUnit !== "CELSIUS") {
      return 8;
    }

    return Math.max(0, Math.min(100, ((celsius - range.min) / (range.max - range.min)) * 100));
  }

  function hexToRgb(hex) {
    return [
      parseInt(hex.slice(1, 3), 16),
      parseInt(hex.slice(3, 5), 16),
      parseInt(hex.slice(5, 7), 16)
    ];
  }

  function rgbToHex(rgb) {
    return "#" + rgb.map(function (channel) {
      var value = Math.max(0, Math.min(255, Math.round(channel)));
      var hex = value.toString(16);
      return hex.length === 1 ? "0" + hex : hex;
    }).join("");
  }

  function mixColor(startColor, endColor, amount) {
    var start = hexToRgb(startColor);
    var end = hexToRgb(endColor);
    return rgbToHex([
      start[0] + (end[0] - start[0]) * amount,
      start[1] + (end[1] - start[1]) * amount,
      start[2] + (end[2] - start[2]) * amount
    ]);
  }

  function colorForPercent(percent, colors) {
    var stops = [
      { at: 0, color: colors.cool },
      { at: 17, color: colors.low },
      { at: 34, color: colors.mild },
      { at: 51, color: colors.normal },
      { at: 68, color: colors.warm },
      { at: 82, color: colors.hot },
      { at: 100, color: colors.critical }
    ];

    if (percent <= stops[0].at) {
      return stops[0].color;
    }

    for (var index = 1; index < stops.length; index += 1) {
      var previous = stops[index - 1];
      var next = stops[index];
      if (percent <= next.at) {
        return mixColor(previous.color, next.color, (percent - previous.at) / (next.at - previous.at));
      }
    }

    return stops[stops.length - 1].color;
  }

  function renderReading(reading) {
    var value = formatValue(reading.value);
    var unit = reading.unit || "C";

    if (value === null || normalizeConnected(reading.connected) === false) {
      render({
        value: "--",
        unit: unit,
        name: reading.name || "Temperature Sensor",
        status: "Sensor unavailable",
        percent: 0,
        color: "#607080"
      });
      return;
    }

    var percent = scalePercent(value, unit);
    var colors = getBarColors();
    applyBarColors(colors);
    render({
      value: value.toFixed(1),
      unit: unit,
      name: reading.name || "Temperature Sensor",
      status: "Live",
      percent: Math.round(percent),
      color: colorForPercent(percent, colors)
    });
  }

  function getBlockingDefaultSensorId() {
    if (!sensorPlugin || typeof sensorPlugin.getDefaultSensorIdBlock !== "function") {
      return null;
    }

    try {
      return sensorPlugin.getDefaultSensorIdBlock("temperature") || null;
    } catch (error) {
      return null;
    }
  }

  function findFirstTemperatureSensorId(sensorIds) {
    var ids = normalizeSensorIds(sensorIds);
    var index = 0;

    function next() {
      if (index >= ids.length) {
        return Promise.resolve(null);
      }

      var id = ids[index++];
      return sensorApi.getSensorType(id)
        .then(function (type) {
          if (String(type || "").toLowerCase() === "temperature") {
            return id;
          }

          return next();
        })
        .catch(next);
    }

    return next();
  }

  function getSelectedSensorId() {
    var configuredSensorId = getConfiguredSensorId();
    if (configuredSensorId) {
      autoSensorId = null;
      return Promise.resolve(configuredSensorId);
    }

    if (autoSensorId) {
      return Promise.resolve(autoSensorId);
    }

    var blockingDefaultSensorId = getBlockingDefaultSensorId();
    if (blockingDefaultSensorId) {
      autoSensorId = blockingDefaultSensorId;
      return Promise.resolve(blockingDefaultSensorId);
    }

    return sensorApi.getDefaultSensorId("temperature")
      .catch(function () {
        return null;
      })
      .then(function (defaultSensorId) {
        if (defaultSensorId) {
          autoSensorId = defaultSensorId;
          return defaultSensorId;
        }

        return sensorApi.getAllSensorIds()
          .then(findFirstTemperatureSensorId)
          .then(function (firstTemperatureSensorId) {
            autoSensorId = firstTemperatureSensorId || null;
            return autoSensorId;
          })
          .catch(function () {
            return null;
          });
      });
  }

  function readSensor(sensorId) {
    return Promise.all([
      sensorApi.getSensorValue(sensorId),
      sensorApi.getSensorUnits(sensorId),
      sensorApi.getSensorName(sensorId),
      sensorApi.sensorIsConnected(sensorId).catch(function () {
        return true;
      })
    ]).then(function (results) {
      return {
        value: results[0],
        unit: results[1] || "C",
        name: results[2] || "Temperature Sensor",
        connected: results[3]
      };
    });
  }

  function updateFromSignal(sensorId, value) {
    var configuredSensorId = getConfiguredSensorId();
    var activeSensorId = configuredSensorId || lastSensorId;
    if (!activeSensorId || sensorId !== activeSensorId) {
      return;
    }

    lastSensorId = activeSensorId;
    renderReading({
      value: value,
      unit: lastUnitsBySensor[sensorId] || "C",
      name: elements.name ? elements.name.textContent : "Temperature Sensor",
      connected: true
    });

    refreshSensor();
  }

  function connectPluginSignals() {
    if (!sensorPlugin || connectedSignalsPlugin === sensorPlugin) {
      return;
    }

    connectedSignalsPlugin = sensorPlugin;

    connectSignal(sensorPlugin.sensorValueChanged, function (sensorId, value) {
      updateFromSignal(sensorId, value);
    });

    connectSignal(sensorPlugin.sensorUnitsChanged, function (sensorId, units) {
      lastUnitsBySensor[sensorId] = units;
      if (sensorId === (getConfiguredSensorId() || lastSensorId)) {
        refreshSensor();
      }
    });

    connectSignal(sensorPlugin.sensorDataChanged, function (sensorId) {
      if (sensorId === (getConfiguredSensorId() || lastSensorId)) {
        refreshSensor();
      }
    });

    connectSignal(sensorPlugin.sensorAdded, function () {
      autoSensorId = null;
      refreshSensor();
    });
    connectSignal(sensorPlugin.sensorRemoved, function (sensorId) {
      if (!lastSensorId || sensorId === lastSensorId) {
        autoSensorId = null;
        refreshSensor();
      }
    });
  }

  function refreshSensor() {
    if (!initSensorApi()) {
      render(DEFAULT_STATE);
      return;
    }

    getSelectedSensorId().then(function (sensorId) {
      if (!sensorId) {
        render({
          value: "--",
          unit: "C",
          name: "Select sensor in iCUE",
          status: "No temperature sensor found",
          percent: 0,
          color: "#607080"
        });
        return;
      }

      lastSensorId = sensorId;
      readSensor(sensorId)
        .then(function (reading) {
          lastUnitsBySensor[sensorId] = reading.unit || "C";
          renderReading(reading);
        })
        .catch(function () {
          render({
            value: "--",
            unit: "C",
            name: "Temperature Sensor",
            status: "Sensor read failed",
            percent: 0,
            color: "#607080"
          });
        });
    });
  }

  function onSensorPluginReady() {
    initSensorApi();
    refreshSensor();
  }

  function startPolling() {
    if (refreshTimer) {
      window.clearInterval(refreshTimer);
    }

    refreshTimer = window.setInterval(refreshSensor, 2000);
  }

  window.icueEvents = {
    onDataUpdated: refreshSensor,
    onICUEInitialized: refreshSensor
  };

  window.pluginSensorsdataproviderEvents = {
    onInitialized: onSensorPluginReady
  };

  ready(function () {
    captureElements();
    render(DEFAULT_STATE);

    if (typeof window.iCUE_initialized !== "undefined" && window.iCUE_initialized) {
      refreshSensor();
    }

    if (typeof iCUE_initialized !== "undefined" && iCUE_initialized) {
      refreshSensor();
    }

    if (typeof window.pluginSensorsdataprovider_initialized !== "undefined" && window.pluginSensorsdataprovider_initialized) {
      onSensorPluginReady();
    }

    if (typeof pluginSensorsdataprovider_initialized !== "undefined" && pluginSensorsdataprovider_initialized) {
      onSensorPluginReady();
    }

    refreshSensor();
    startPolling();
  });
}());
