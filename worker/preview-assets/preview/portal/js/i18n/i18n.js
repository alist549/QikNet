var I18nObj = {
  labelObj: {
    en_US: "English",
    es_ES: "Espa帽ol",
    fr_FR: "Fran莽ais",
    th_TH: "喙勦笚喔?",
    tr_TR: "T眉rk莽e",
    vi_VN: "Ti岷縩g Vi峄噒",
    zh_CN: "绠€浣撲腑鏂?",
  },

  currentLang: "en_US",
  activedObj: LandObj.en_US,

  init: function (data) {
    var customHtml = (data && data.custom_html) || {};
    var langs = customHtml.lang;
    if (langs && langs.length > 0) {
      this.currentLang = langs[0];
      if (langs.length > 1) {
        this.renderLangMenu(langs);
      }
    }

    this.activedObj = LandObj[this.currentLang] || LandObj.en_US;
  },

  renderLangMenu: function (langs) {
    var oldMenu = document.getElementById("language_select");
    if (oldMenu) oldMenu.remove();
    var menu = document.createElement("select");
    menu.id = "language_select";
    menu.className = "language-select";
    menu.setAttribute("aria-label", "Language");
    langs.forEach(function (lang) {
      var option = document.createElement("option");
      option.value = lang;
      option.textContent = I18nObj.labelObj[lang] || lang;
      menu.appendChild(option);
    });
    menu.value = this.currentLang;
    menu.onchange = function () { I18nObj.changeLang(menu.value); };
    document.getElementById("body_content").appendChild(menu);
  },

  $t: function (key) {
    if (this.activedObj[key]) {
      return this.activedObj[key];
    }
    return key;
  },

  changeLang: function (lang) {
    document.getElementById("login_msg").textContent = "";

    this.currentLang = lang;
    this.activedObj = LandObj[lang] || LandObj.en_US;
    this.renderHtmlLang();
  },

  renderHtmlLang: function () {
    document.querySelectorAll("[data-i18n]").forEach(function (element) {
      element.textContent = I18nObj.$t(element.getAttribute("data-i18n"));
    });
    document.querySelectorAll("[data-i18n-placeholder]").forEach(function (input) {
      input.placeholder = I18nObj.$t(input.getAttribute("data-i18n-placeholder"));
    });
  },
};
