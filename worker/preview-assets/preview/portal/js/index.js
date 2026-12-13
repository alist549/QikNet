function loadConfig(data) {
  IndexObj.hasConfigLoaded = true;
  IndexObj.init(data, { source: "config" });
  document.documentElement.classList.add("portal-ready");
}

var CustomPortalCopy = {
  branch_code: "STN_08",
  pricing_text: "$0.25-2 hours/$0.50-6 hours/$1-Full day/$5-7 days",
  branch_notice: document.querySelector("#branch_voucher_copy .branch-voucher-text").textContent,
  login_help_text: "Enter your voucher code to continue to the internet.",
};

var DefaultPortalConfig = {
  post_url: "",
  oneclick: {
    oneclick_validity: "0",
    oneclick_qos: {
      up_rate: "0",
      down_rate: "0",
    },
    oneclick_times: "0",
  },
  custom_html: {
    login_options: ["voucher"],
    lang: ["en_US"],
    branch_code: "",
  },
};

var IndexObj = {
  currentOption: "",
  loginOptions: [],
  isSubmitting: false,
  hasBoundEvents: false,
  hasConfigLoaded: false,
  readyPollTimer: null,
  cooldownTimer: null,
  bootTimestamp: new Date().getTime(),
  lastConfig: DefaultPortalConfig,
  authCooldownMs: 12000,
  authAttemptStorageKey: "qiknet_last_auth_attempt_at_v2",
  lastAuthAttemptAt: 0,
  paynowPurchaseUrl: "https://qiknet-wifi.web.app/buy",
  hasTriedAutoConnect: false,
  autoConnectTimer: null,

  LOGIN_OPTION: {
    VOUCHER: "voucher",
    FIXACCOUNT: "fixaccount",
    PASS: "pass",
  },

  init: function (data) {
    if (!this.bootTimestamp) {
      this.bootTimestamp = new Date().getTime();
    }
    var normalizedData = this.normalizeConfig(data);
    this.lastConfig = normalizedData;
    this.loadJson(normalizedData);
    this.initEvent();
    this.refreshPortalState();
    this.syncEcoCashLink();
    this.maybeAutoConnect();
  },

  normalizeConfig: function (data) {
    var incoming = data || {};
    var incomingCustomHtml = incoming.custom_html || {};
    var normalizedData = {
      post_url: incoming.post_url || DefaultPortalConfig.post_url,
      oneclick: incoming.oneclick || DefaultPortalConfig.oneclick,
      custom_html: {
        login_options: incomingCustomHtml.login_options || DefaultPortalConfig.custom_html.login_options.slice(0),
        lang: incomingCustomHtml.lang || DefaultPortalConfig.custom_html.lang.slice(0),
        branch_code: incomingCustomHtml.branch_code || DefaultPortalConfig.custom_html.branch_code,
      },
    };

    if (
      !normalizedData.custom_html.login_options ||
      !normalizedData.custom_html.login_options.length
    ) {
      normalizedData.custom_html.login_options =
        DefaultPortalConfig.custom_html.login_options.slice(0);
    }

    if (!normalizedData.custom_html.lang || !normalizedData.custom_html.lang.length) {
      normalizedData.custom_html.lang =
        DefaultPortalConfig.custom_html.lang.slice(0);
    }

    return normalizedData;
  },

  refreshPortalState: function () {
    var self = this;
    this.updateLoginAvailability();

    if (this.isPortalReady()) {
      if (this.readyPollTimer) {
        window.clearInterval(this.readyPollTimer);
        this.readyPollTimer = null;
      }
      return;
    }

    if (this.readyPollTimer) {
      return;
    }

    this.readyPollTimer = window.setInterval(function () {
      self.updateLoginAvailability();
      if (self.isPortalReady()) {
        window.clearInterval(self.readyPollTimer);
        self.readyPollTimer = null;
      }
    }, 350);
  },

  isPortalReady: function () {
    return !!(this.hasConfigLoaded && this.getSessionId());
  },

  updateLoginAvailability: function () {
    var button = document.getElementById("login_btn");
    var cooldownRemaining = 0;

    if (!button) {
      return;
    }

    if (this.isSubmitting) {
      return;
    }

    cooldownRemaining = this.getAuthCooldownRemaining();
    if (cooldownRemaining > 0) {
      button.disabled = true;
      button.setAttribute("aria-disabled", "true");
      button.classList.add("is-disabled");
      button.querySelector(".btn-label").textContent = "Wait " + Math.ceil(cooldownRemaining / 1000) + "s";
      this.scheduleCooldownRefresh(cooldownRemaining);
      return;
    }

    button.disabled = false;
    button.setAttribute("aria-disabled", "false");
    button.classList.remove("is-disabled");
    button.querySelector(".btn-label").textContent = I18nObj.$t("login");
  },

  loadJson: function (data) {
    I18nObj.init(data);
    this.renderHtml(data);
  },

  initEvent: function () {
    if (this.hasBoundEvents) {
      return;
    }

    this.hasBoundEvents = true;
    var self = this;
    document.querySelector(".login-form-wrapper").addEventListener("keydown", function (event) {
      if (event.target.tagName === "INPUT" && (event.key === "Enter" || event.keyCode === 13)) {
        event.preventDefault();
        self.onLogin();
      }
    });

    document.getElementById("ecocash_btn").addEventListener("click", function () {
      self.syncEcoCashLink();
      self.setActionLoading(this, true);
    });

    window.addEventListener("pageshow", function () {
      self.resetActionStates();
      self.refreshPortalState();
      self.syncEcoCashLink();
      self.maybeAutoConnect();
    });

    window.addEventListener("load", function () {
      self.resetActionStates();
      self.refreshPortalState();
      self.syncEcoCashLink();
      self.maybeAutoConnect();
    });

    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) {
        self.resetActionStates();
        self.refreshPortalState();
        self.syncEcoCashLink();
        self.maybeAutoConnect();
      }
    });
  },

  resetActionStates: function () {
    if (this.isSubmitting) {
      return;
    }

    this.setActionLoading(document.getElementById("login_btn"), false);
    this.setActionLoading(document.getElementById("ecocash_btn"), false);
  },

  renderHtml: function (data) {
    var customHtml = (data && data.custom_html) || {};
    var loginOptions = customHtml.login_options;
    this.loginOptions = loginOptions;

    if (!loginOptions || !loginOptions.length) {
      return false;
    }

    var priorityOrder = [
      this.LOGIN_OPTION.VOUCHER,
      this.LOGIN_OPTION.FIXACCOUNT,
      this.LOGIN_OPTION.PASS,
    ];
    var currentOption = null;
    var i = 0;

    for (i = 0; i < priorityOrder.length; i++) {
      if (this.inArray(loginOptions, priorityOrder[i])) {
        currentOption = priorityOrder[i];
        this.currentOption = currentOption;
        break;
      }
    }

    if (!currentOption) {
      return false;
    }

    I18nObj.renderHtmlLang();
    this.renderCustomCopy(data);
    this.renderLoginHtml(loginOptions);
    this.renderCurrentLogin(currentOption);
    this.syncLoginButtonLabel();
  },

  renderHtmlLang: function () {},

  renderCustomCopy: function (data) {
    var customHtmlConfig = (data && data.custom_html) || {};
    var customHtml = {
      pricing_text:
        customHtmlConfig.pricing_text || CustomPortalCopy.pricing_text,
      branch_notice:
        customHtmlConfig.branch_notice || CustomPortalCopy.branch_notice,
      login_help_text:
        customHtmlConfig.login_help_text || CustomPortalCopy.login_help_text,
    };

    if (customHtml.pricing_text) {
      var pricingItems = customHtml.pricing_text.split("/");
      var pricing = document.getElementById("brand_pricing");
      pricing.textContent = "";
      for (var i = 0; i < pricingItems.length; i++) {
        var item = this.safeTrim(pricingItems[i]);
        if (!item) continue;
        var divider = item.indexOf("-");
        var card = document.createElement("span");
        card.className = "pricing-pill";
        if (divider > -1) {
          var duration = document.createElement("span");
          duration.className = "duration";
          duration.textContent = item.slice(divider + 1);
          card.appendChild(duration);
        }
        var price = document.createElement("strong");
        price.className = "price";
        price.textContent = divider > -1 ? item.slice(0, divider) : item;
        card.appendChild(price);
        pricing.appendChild(card);
      }
    }

    if (customHtml.branch_notice) {
      document.querySelector("#branch_voucher_copy .branch-voucher-text").textContent = customHtml.branch_notice;
    }

    if (customHtml.login_help_text) {
      document.getElementById("login_help_text").textContent = customHtml.login_help_text;
    }

  },

  renderLoginHtml: function (loginOptions) {
    document.getElementById("login_split_line").classList.toggle("hide", loginOptions.length < 2);
  },

  renderCurrentLogin: function (currentOption) {
    var titleKey = currentOption === "pass" ? "one_click_login" :
      currentOption === "fixaccount" ? "account_login" : "voucher_login";
    var title = document.querySelector(".login-form-title");
    title.setAttribute("data-i18n", titleKey);
    title.textContent = I18nObj.$t(titleKey);

    var self = this;
    ["voucher", "fixaccount", "pass"].forEach(function (option) {
      document.querySelectorAll(".login-form-wrapper .login-item-" + option).forEach(function (field) {
        field.classList.toggle("hide", option !== currentOption);
      });
      var button = document.querySelector(".other-btn-wrapper .login-item-" + option);
      button.classList.toggle("hide", option === currentOption || self.loginOptions.indexOf(option) === -1);
    });
  },

  changeLoginOption: function (currentOption) {
    this.currentOption = currentOption;
    this.renderCurrentLogin(currentOption);
  },

  onLogin: function () {
    if (this.isSubmitting) {
      return false;
    }

    var paramObj = {};

    switch (this.currentOption) {
      case this.LOGIN_OPTION.FIXACCOUNT:
        paramObj.account = document.getElementById("account_input").value;
        paramObj.password = document.getElementById("account_password").value;
        break;
      case this.LOGIN_OPTION.VOUCHER:
        paramObj.account = document.getElementById("voucher_code").value;
        break;
      case this.LOGIN_OPTION.PASS:
        break;
    }

    if (!this.validateLoginForm()) {
      return false;
    }

    if (!this.canAttemptLogin()) {
      return false;
    }

    this.attemptLoginWithReadyWait(paramObj);
    return false;
  },

  attemptLoginWithReadyWait: function (paramObj) {
    var self = this;
    var startedAt = new Date().getTime();

    document.getElementById("login_msg").textContent = "";
    this.setActionLoading(document.getElementById("login_btn"), true, "Preparing...");

    function tryLogin() {
      var sessionId = self.getSessionId();
      var elapsed = new Date().getTime() - startedAt;

      if (!self.hasConfigLoaded || !sessionId) {
        if (elapsed < 2500) {
          window.setTimeout(tryLogin, 250);
          return;
        }

        self.setActionLoading(document.getElementById("login_btn"), false);
        document.getElementById("login_msg").textContent = "Portal is still preparing. Please tap Login again in a moment.";
        return;
      }

      self.submitLogin(paramObj, sessionId);
    }

    tryLogin();
  },

  submitLogin: function (paramObj, sessionId) {
    this.setActionLoading(document.getElementById("login_btn"), true, "Logging in...");
    this.markAuthAttempt();
    paramObj.lang = I18nObj.currentLang;
    paramObj.authType = this.currentOption;
    paramObj.sessionId = sessionId;

    var self = this;
    var request = new XMLHttpRequest();
    request.open("POST", "/api/auth/general", true);
    request.setRequestHeader("Content-Type", "application/json");
    request.setRequestHeader("Accept", "application/json, text/plain, */*");
    request.setRequestHeader("X-Requested-With", "XMLHttpRequest");
    request.timeout = 15000;

    function fail(message) {
      document.getElementById("login_msg").textContent = message || "Login failed. Please try again.";
      self.setActionLoading(document.getElementById("login_btn"), false);
    }
    request.onload = function () {
      var response;
      try {
        response = JSON.parse(request.responseText);
      } catch (e) {
        fail();
        return;
      }
      if (request.status < 200 || request.status >= 300 || !response || !response.success || !response.result) {
        fail(response && response.message);
        return;
      }
      self.setActionLoading(document.getElementById("login_btn"), false);
      window.setTimeout(function () {
        self.resetActionStates();
        self.refreshPortalState();
      }, 2000);
      if (response.result.logonUrl) {
        window.location.replace(response.result.logonUrl);
      }
    };
    request.onerror = request.onabort = function () { fail(); };
    request.ontimeout = function () { fail("Login timed out. Please try again."); };
    request.send(JSON.stringify(paramObj));
    return false;
  },

  syncEcoCashLink: function () {
    var button = document.getElementById("ecocash_btn");

    if (!button) {
      return;
    }

    button.setAttribute("href", this.buildEcoCashUrl());
  },

  buildEcoCashUrl: function () {
    var sessionId = this.getSessionId();
    var params = {
      source: "ruijie",
      portalProvider: "ruijie",
      portalReturnUrl: this.getCleanPortalReturnUrl(),
    };

    if (sessionId) {
      params.portalSessionId = sessionId;
    }

    var branchCode = this.getConfiguredBranchCode();
    if (branchCode) {
      params.portalBranchCode = branchCode;
    }

    return this.appendQueryParams(this.paynowPurchaseUrl, params);
  },

  getConfiguredBranchCode: function () {
    var customHtml = (this.lastConfig && this.lastConfig.custom_html) || {};
    return this.safeTrim(customHtml.branch_code || CustomPortalCopy.branch_code);
  },

  maybeAutoConnect: function () {
    var voucherCode = this.getAutoVoucherCode();
    var cooldownRemaining = 0;

    if (this.hasTriedAutoConnect || !voucherCode || !this.isAutoConnectRequested()) {
      return;
    }

    if (!this.hasConfigLoaded || !this.getSessionId()) {
      this.scheduleAutoConnectCheck(350);
      return;
    }

    if (!this.inArray(this.loginOptions || [], this.LOGIN_OPTION.VOUCHER)) {
      return;
    }

    cooldownRemaining = this.getAuthCooldownRemaining();
    if (cooldownRemaining > 0) {
      document.getElementById("voucher_code").value = voucherCode;
      document.getElementById("login_msg").textContent = "Connecting paid voucher in " + Math.ceil(cooldownRemaining / 1000) + " seconds...";
      this.scheduleAutoConnectCheck(cooldownRemaining + 100);
      return;
    }

    this.hasTriedAutoConnect = true;
    this.changeLoginOption(this.LOGIN_OPTION.VOUCHER);
    document.getElementById("voucher_code").value = voucherCode;
    document.getElementById("login_msg").textContent = "Connecting paid voucher...";
    this.attemptLoginWithReadyWait({ account: voucherCode });
  },

  scheduleAutoConnectCheck: function (delay) {
    var self = this;

    if (this.autoConnectTimer) {
      return;
    }

    this.autoConnectTimer = window.setTimeout(function () {
      self.autoConnectTimer = null;
      self.maybeAutoConnect();
    }, Math.min(Math.max(delay || 350, 250), this.authCooldownMs));
  },

  isAutoConnectRequested: function () {
    var autoConnect = this.safeTrim(this.getDecodedParamVal("autoConnect")).toLowerCase();

    return (
      !!this.getDecodedParamVal("autoVoucher") ||
      autoConnect === "1" ||
      autoConnect === "true" ||
      autoConnect === "yes"
    );
  },

  getAutoVoucherCode: function () {
    return this.safeTrim(
      this.getDecodedParamVal("autoVoucher") ||
        this.getDecodedParamVal("voucherCode") ||
        this.getDecodedParamVal("account")
    );
  },

  canAttemptLogin: function () {
    var remaining = this.getAuthCooldownRemaining();

    if (remaining <= 0) {
      return true;
    }

    document.getElementById("login_msg").textContent = "Please wait " + Math.ceil(remaining / 1000) + " seconds before trying again.";
    this.updateLoginAvailability();
    return false;
  },

  markAuthAttempt: function () {
    var now = new Date().getTime();
    this.lastAuthAttemptAt = now;
    this.setStoredValue(this.authAttemptStorageKey, String(now));
    this.scheduleCooldownRefresh(this.authCooldownMs);
  },

  getAuthCooldownRemaining: function () {
    var now = new Date().getTime();
    var lastAttempt = this.getLastAuthAttemptAt(now);
    var elapsed = now - lastAttempt;
    var remaining = this.authCooldownMs - elapsed;

    if (lastAttempt > now) {
      this.lastAuthAttemptAt = 0;
      this.removeStoredValue(this.authAttemptStorageKey);
      return 0;
    }

    if (remaining <= 0) {
      return 0;
    }

    return Math.min(remaining, this.authCooldownMs);
  },

  getLastAuthAttemptAt: function (now) {
    var storedValue = this.getStoredValue(this.authAttemptStorageKey);
    var parsedValue = parseInt(storedValue, 10);
    var currentTime = now || new Date().getTime();

    if (this.lastAuthAttemptAt > currentTime) {
      this.lastAuthAttemptAt = 0;
    }

    if (!isNaN(parsedValue) && parsedValue > currentTime) {
      this.removeStoredValue(this.authAttemptStorageKey);
      return this.lastAuthAttemptAt || 0;
    }

    if (!isNaN(parsedValue) && parsedValue > this.lastAuthAttemptAt) {
      this.lastAuthAttemptAt = parsedValue;
    }

    return this.lastAuthAttemptAt || 0;
  },

  scheduleCooldownRefresh: function (cooldownRemaining) {
    var self = this;
    var delay = Math.min(Math.max(cooldownRemaining || 1000, 250), 1000);

    if (this.cooldownTimer) {
      return;
    }

    this.cooldownTimer = window.setTimeout(function () {
      self.cooldownTimer = null;
      self.updateLoginAvailability();
    }, delay);
  },

  getStoredValue: function (key) {
    try {
      return window.localStorage ? window.localStorage.getItem(key) : null;
    } catch (e) {
      return null;
    }
  },

  setStoredValue: function (key, value) {
    try {
      if (window.localStorage) {
        window.localStorage.setItem(key, value);
      }
    } catch (e) {}
  },

  removeStoredValue: function (key) {
    try {
      if (window.localStorage) {
        window.localStorage.removeItem(key);
      }
    } catch (e) {}
  },

  validateLoginForm: function () {
    document.getElementById("login_msg").textContent = "";
    if (!this.currentOption) {
      return true;
    }

    switch (this.currentOption) {
      case this.LOGIN_OPTION.PASS:
        return true;
      case this.LOGIN_OPTION.FIXACCOUNT:
        return this.validateAccountForm();
      case this.LOGIN_OPTION.VOUCHER:
      default:
        return this.validateVoucherForm();
    }
  },

  validateVoucherForm: function () {
    var voucherCode = this.safeTrim(document.getElementById("voucher_code").value);
    if (!voucherCode) {
      document.getElementById("login_msg").textContent = I18nObj.$t("please_enter_access_code");
      document.getElementById("voucher_code").focus();
      return false;
    }
    return true;
  },

  validateAccountForm: function () {
    var accountVal = this.safeTrim(document.getElementById("account_input").value);
    var accountPwd = this.safeTrim(document.getElementById("account_password").value);
    if (!accountVal) {
      document.getElementById("login_msg").textContent = I18nObj.$t("please_enter_account");
      document.getElementById("account_input").focus();
      return false;
    }
    if (!accountPwd) {
      document.getElementById("login_msg").textContent = I18nObj.$t("please_enter_pwd");
      document.getElementById("account_password").focus();
      return false;
    }
    return true;
  },

  syncLoginButtonLabel: function () {
    if (this.isSubmitting) {
      return;
    }

    this.updateLoginAvailability();
  },

  setActionLoading: function (target, isLoading, loadingLabel) {
    target.classList.toggle("is-loading", !!isLoading);
    target.setAttribute("aria-busy", String(!!isLoading));

    if (target.tagName === "BUTTON") {
      this.isSubmitting = !!isLoading;
      target.disabled = !!isLoading;
      target
        .querySelector(".btn-label")
        .textContent = isLoading ? loadingLabel || "Loading..." : I18nObj.$t("login");

      if (!isLoading) {
        this.updateLoginAvailability();
      }
    }
  },

  getSessionId: function () {
    return this._getParamVal("sessionId");
  },

  getDecodedParamVal: function (paramName) {
    return this.decodeQueryValue(this._getParamVal(paramName) || "");
  },

  getCleanPortalReturnUrl: function () {
    var currentUrl = "";

    try {
      currentUrl = window.location && window.location.href ? window.location.href : "";
    } catch (e) {}

    return this.stripQueryParams(currentUrl, [
      "autoConnect",
      "autoVoucher",
      "voucherCode",
      "account",
      "paymentReference",
    ]);
  },

  appendQueryParams: function (url, params) {
    var pairs = [];
    var key;

    for (key in params) {
      if (params.hasOwnProperty(key) && params[key]) {
        pairs.push(encodeURIComponent(key) + "=" + encodeURIComponent(params[key]));
      }
    }

    if (!pairs.length) {
      return url;
    }

    return url + (url.indexOf("?") === -1 ? "?" : "&") + pairs.join("&");
  },

  stripQueryParams: function (url, namesToStrip) {
    var hashParts;
    var hash = "";
    var urlParts;
    var base;
    var query;
    var queryParts;
    var keptParts = [];
    var stripMap = {};
    var i = 0;

    if (!url) {
      return "";
    }

    for (i = 0; i < namesToStrip.length; i++) {
      stripMap[String(namesToStrip[i]).toLowerCase()] = true;
    }

    hashParts = url.split("#");
    if (hashParts.length > 1) {
      hash = "#" + hashParts.slice(1).join("#");
    }

    urlParts = hashParts[0].split("?");
    base = urlParts[0];
    query = urlParts.length > 1 ? urlParts.slice(1).join("?") : "";

    if (!query) {
      return base + hash;
    }

    queryParts = query.split("&");
    for (i = 0; i < queryParts.length; i++) {
      var pair = queryParts[i];
      var key = this.decodeQueryValue(pair.split("=")[0]).toLowerCase();
      if (!stripMap[key]) {
        keptParts.push(pair);
      }
    }

    return base + (keptParts.length ? "?" + keptParts.join("&") : "") + hash;
  },

  _getParamVal: function (paras) {
    var urls = [];
    var i = 0;

    try {
      if (window.location && window.location.href) {
        urls.push(window.location.href);
      }
    } catch (e1) {}

    try {
      if (window.self && window.self.location && window.self.location.href) {
        urls.push(window.self.location.href);
      }
    } catch (e2) {}

    try {
      if (window.parent && window.parent.location && window.parent.location.href) {
        urls.push(window.parent.location.href);
      }
    } catch (e3) {}

    try {
      if (window.top && window.top.location && window.top.location.href) {
        urls.push(window.top.location.href);
      }
    } catch (e4) {}

    try {
      if (document.referrer) {
        urls.push(document.referrer);
      }
    } catch (e5) {}

    for (i = 0; i < urls.length; i++) {
      var value = this.extractParamFromUrl(urls[i], paras);
      if (value) {
        return value;
      }
    }

    return null;
  },

  extractParamFromUrl: function (url, paras) {
    var decodedUrl;
    var queryString;
    var paraString;
    var paraObj = {};
    var i = 0;

    if (!url) {
      return null;
    }

    try {
      decodedUrl = decodeURI(url);
    } catch (e) {
      decodedUrl = url;
    }

    queryString = decodedUrl.split("?")[1];
    if (!queryString) {
      return null;
    }

    queryString = queryString.split("#")[0];
    paraString = queryString.split("&");
    for (i = 0; i < paraString.length; i++) {
      var pair = paraString[i].split("=");
      if (pair.length >= 2) {
        paraObj[pair[0].toLowerCase()] = pair.slice(1).join("=");
      }
    }

    return paraObj[paras.toLowerCase()] || null;
  },

  inArray: function (list, value) {
    if (!list || !list.length) {
      return false;
    }

    var i = 0;
    for (i = 0; i < list.length; i++) {
      if (list[i] === value) {
        return true;
      }
    }

    return false;
  },

  safeTrim: function (value) {
    return String(value || "").replace(/^\s+|\s+$/g, "");
  },

  decodeQueryValue: function (value) {
    try {
      return decodeURIComponent(String(value || "").replace(/\+/g, "%20"));
    } catch (e) {
      return String(value || "");
    }
  },
};

IndexObj.init(DefaultPortalConfig, { source: "fallback" });
