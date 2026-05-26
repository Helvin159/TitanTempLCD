(function () {
  "use strict";

  if (window.SimpleSensorApiWrapper) {
    return;
  }

  function SimpleSensorApiWrapper(plugin, timeoutMs) {
    this.plugin = plugin || null;
    this.timeoutMs = timeoutMs || 5000;
    this.nextRequestId = 1;
    this.pending = {};

    if (this.plugin && this.plugin.asyncResponse && typeof this.plugin.asyncResponse.connect === "function") {
      this.plugin.asyncResponse.connect(this._handleResponse.bind(this));
    }
  }

  SimpleSensorApiWrapper.prototype._handleResponse = function (requestId, value) {
    var pending = this.pending[requestId];
    if (!pending) {
      return;
    }

    window.clearTimeout(pending.timer);
    delete this.pending[requestId];
    pending.resolve(value);
  };

  SimpleSensorApiWrapper.prototype._request = function (methodName, args) {
    var plugin = this.plugin;
    var requestId = this.nextRequestId++;
    var self = this;

    if (!plugin || typeof plugin[methodName] !== "function") {
      return Promise.reject(new Error("Sensors plugin method unavailable: " + methodName));
    }

    return new Promise(function (resolve, reject) {
      var timer = window.setTimeout(function () {
        delete self.pending[requestId];
        reject(new Error("Sensors plugin request timed out: " + methodName));
      }, self.timeoutMs);

      self.pending[requestId] = {
        resolve: resolve,
        reject: reject,
        timer: timer
      };

      try {
        plugin[methodName].apply(plugin, [requestId].concat(args || []));
      } catch (error) {
        window.clearTimeout(timer);
        delete self.pending[requestId];
        reject(error);
      }
    });
  };

  SimpleSensorApiWrapper.prototype.getSensorValue = function (sensorId) {
    return this._request("getSensorValue", [sensorId]);
  };

  SimpleSensorApiWrapper.prototype.getSensorUnits = function (sensorId) {
    return this._request("getSensorUnits", [sensorId]);
  };

  SimpleSensorApiWrapper.prototype.getSensorName = function (sensorId) {
    return this._request("getSensorName", [sensorId]);
  };

  SimpleSensorApiWrapper.prototype.getSensorDeviceName = function (sensorId) {
    return this._request("getSensorDeviceName", [sensorId]);
  };

  SimpleSensorApiWrapper.prototype.getSensorType = function (sensorId) {
    return this._request("getSensorType", [sensorId]);
  };

  SimpleSensorApiWrapper.prototype.getSensorKind = function (sensorId) {
    return this._request("getSensorKind", [sensorId]);
  };

  SimpleSensorApiWrapper.prototype.getAllSensorIds = function () {
    return this._request("getAllSensorIds");
  };

  SimpleSensorApiWrapper.prototype.sensorIsConnected = function (sensorId) {
    return this._request("sensorIsConnected", [sensorId]);
  };

  SimpleSensorApiWrapper.prototype.getDefaultSensorId = function (sensorType) {
    return this._request("getDefaultSensorId", [sensorType]);
  };

  window.SimpleSensorApiWrapper = SimpleSensorApiWrapper;
}());
