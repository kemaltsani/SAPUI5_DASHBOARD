sap.ui.define([
	"sap/ui/core/mvc/Controller",
	"sap/ui/model/json/JSONModel",
	"sap/ui/model/Filter",
	"sap/ui/model/FilterOperator",
	"hr/executive/dashboard/util/ValueHelp",
	"sap/viz/ui5/format/ChartFormatter",
	"sap/viz/ui5/api/env/Format",
	"sap/viz/ui5/controls/common/feeds/FeedItem" // ✅ add
], function(Controller, JSONModel, Filter, FilterOperator, ValueHelp, ChartFormatter, Format, FeedItem) {

	"use strict";

	return Controller.extend("hr.executive.dashboard.controller.App", {
		_previousKpi: null,

		onInit: async function() {
			this._chartFormatter = ChartFormatter.getInstance();
			Format.numericFormatter(this._chartFormatter);
			this._fmtRegistered = {};

			this.oOData = this.getView().getModel("odata");
			this.oLocalModel = new JSONModel();
			this.getView().setModel(this.oLocalModel);

			this.oUIModel = new JSONModel({
				aiFormVisible: false,
				aiPromptHtml: ""
			});
			this.getView().setModel(this.oUIModel, "ui");

			// ⏳ wait until defaults exist
			await this._loadDefaultMonthYear();

			// ✅ now KPI uses default Year + Month
			await this._loadAllData();

			this._initChartAnimations();

		},


		/* ================================================
		   LOAD ALL ODATA ENTITIES
		================================================= */
		_loadAllData: async function() {
			return this._withPageLoading("Loading dashboard...", async () => {
				var oCombined = {
					kpi: {},
					hc: [],
					employeeCost: [],
					benefitKind: [],
					totalCost: [],
					pillar: [],
					companyCode: []
				};

				// ⏳ Wait until default Month + Year is ready
				const oMonth = this.byId("monthFilter");
				const oYear = this.byId("yearFilter");

				const currentMonth = oMonth.data("KEY");
				const currentYear = oYear.data("KEY");

				/* ==============================
				   KPI – CURRENT PERIOD (SELECT-OPTIONS)
				============================== */
				const aCurrentFilters = this._buildODataFilters({
					pillars: [],
					companyCodes: [],
					months: [currentMonth],
					years: [currentYear]
				});

				this.oOData.attachRequestSent(function(oEvent) {
					console.log("OData URL:", oEvent.getParameter("url"));
				});

				const kpiRes = await this._readOData("/KPISet", aCurrentFilters);
				const r = kpiRes.results[0] || {};

				oCombined.kpi = {
					HeadCount: Number(r.Headcount || 0),
					TakeHomePay: Number(r.Takehomepay || 0),
					EmployeeCost: Number(r.Employeecost || 0),
					BenefitInKind: Number(r.Benefitinkind || 0),
					TotalCost: Number(r.Totalcost || 0)
				};

				/* ==============================
				   KPI – PREVIOUS PERIOD (SELECT-OPTIONS)
				============================== */
				const prev = this._getPreviousPeriod(currentYear, currentMonth);

				const aPrevFilters = this._buildODataFilters({
					pillars: [],
					companyCodes: [],
					months: [prev.Month],
					years: [prev.Year]
				});

				const prevRes = await this._readOData("/KPISet", aPrevFilters);
				const p = prevRes.results[0] || {};

				this._previousKpi = {
					HeadCount: Number(p.Headcount || 0),
					TakeHomePay: Number(p.Takehomepay || 0),
					EmployeeCost: Number(p.Employeecost || 0),
					BenefitInKind: Number(p.Benefitinkind || 0),
					TotalCost: Number(p.Totalcost || 0)
				};

				let p2 = this._readPromise("/HCSet").then(res => {
					oCombined.hc = res.results.map(r => ({
						month: r.Month,
						value: r.Value
					}));
				});

				let p3 = this._readPromise("/EmployeeCostSet").then(res => {
					oCombined.employeeCost = res.results.map(r => ({
						month: r.Month,
						amount: r.Amount
					}));
				});

				let p4 = this._readPromise("/BenefitKindSet").then(res => {
					oCombined.benefitKind = res.results.map(r => ({
						month: r.Month,
						amount: r.Amount
					}));
				});

				let p5 = this._readPromise("/TotalCostSet").then(res => {
					oCombined.totalCost = res.results.map(r => ({
						month: r.Month,
						amount: r.Amount
					}));
				});

				let p6 = this._readPromise("/PillarSet").then(res => {
					oCombined.pillar = res.results.map(r => ({
						key: r.Key,
						name: r.Name
					}));
				});

				let p7 = this._readPromise("/CompanyCodeSet").then(res => {
					oCombined.companyCode = res.results.map(r => ({
						key: r.Key,
						name: r.Name
					}));
				});

				Promise.all([p2, p3, p4, p5, p6, p7]).then(() => {

					// Store original copy for filtering
					this._originalData = structuredClone(oCombined);

					// Push into UI model
					this.oLocalModel.setData(oCombined);

					this._applyAutoScaleCharts(); // ✅ add this line

					// 🎯 Apply trend BEFORE animation
					this._applyKpiTrend(oCombined.kpi);

					// Start UI animations
					this._startKpiCountUp();
					this._applyChartAnimation();

					setTimeout(() => {
						this._fadeInCharts();
						this._scrollToTop();
					}, 20);
				});
			});
		},

		/* ================================================
		   EXISTING FUNCTIONS (ANIMATION, FILTER, THEME)
		   — NO CHANGE (Still works with LocalModel)
		================================================= */
		_scrollToTop: function() {
			const oPage = this.getView().byId("_IDGenPage1");
			if (oPage?.getScrollDelegate()) {
				oPage.getScrollDelegate().scrollTo(0, 0);
			}
			window.scrollTo(0, 0);
		},

		_startKpiCountUp: function() {

			const oView = this.getView();
			const kpi = this.oLocalModel.getProperty("/kpi") || {};

			const animate = (oText, value, isCurrency = false) => {
				if (!oText) return;

				// 🔹 Reset animation state
				oText
					.removeStyleClass("kpiVisible")
					.removeStyleClass("kpiHeartbeat")
					.setText("0");

				let startTime = null;
				const end = Number(value) || 0;
				const duration = 900;

				const step = (timestamp) => {
					if (!startTime) startTime = timestamp;

					const progress = Math.min((timestamp - startTime) / duration, 1);
					const current = Math.floor(progress * end);

					if (isCurrency) {
						oText.setText(this._formatShortNumber(current));
						oText.setTooltip(this._formatCurrencyFull(end, "IDR"));
					} else {
						oText.setText(current.toLocaleString());
						oText.setTooltip(end.toLocaleString());
					}

					if (progress < 1) {
						requestAnimationFrame(step);
					}
				};

				requestAnimationFrame(step);

				// 🔹 Fade + slide in
				setTimeout(() => {
					oText.addStyleClass("kpiVisible");
				}, 40);

				// 🔹 Heartbeat AFTER number settles
				setTimeout(() => {
					oText.addStyleClass("kpiHeartbeat");

					// remove class so it can replay next time
					setTimeout(() => {
						oText.removeStyleClass("kpiHeartbeat");
					}, 1000);

				}, duration + 80);
			};

			// Head Count
			animate(oView.byId("kpiHC"), kpi.HeadCount, false);

			// Currency KPIs
			animate(oView.byId("kpiTHP"), kpi.TakeHomePay, true);
			animate(oView.byId("kpiEmpCost"), kpi.EmployeeCost, true);
			animate(oView.byId("kpiBIK"), kpi.BenefitInKind, true);
			animate(oView.byId("kpiTC"), kpi.TotalCost, true);

			// Start continuous heartbeat
			this._startKpiHeartbeat();
		},


		onAfterRendering: function() {
			// // this._applyDarkVizProperties();
			// ["chartActive", "chartDept", "chartLeave", "chartGender"].forEach(id => {
			// 	this._bindAxisHover(id);
			// });

			this._initChartAnimations();
			setTimeout(() => this._applyAutoScaleCharts(), 0);
		},

		_applyChartAnimation: function() {
			const charts = [
				"chartActive", "chartDept", "chartLeave", "chartGender"
			].map(id => this.getView().byId(id));

			charts.forEach(c => {
				if (!c) return;
				c.setVizProperties({
					plotArea: {
						animation: {
							dataLoading: true,
							resizing: true
						}
					}
				});
			});
		},

		_fadeOutCharts: function() {
			["chartActive", "chartDept", "chartLeave", "chartGender"].forEach(id => {
				const c = this.getView().byId(id);
				if (c) c.removeStyleClass("chartVisible").addStyleClass("chartFade");
			});
		},

		_fadeInCharts: function() {
			["chartActive", "chartDept", "chartLeave", "chartGender"].forEach(id => {
				const c = this.getView().byId(id);
				if (c) c.removeStyleClass("chartFade").addStyleClass("chartVisible");
			});
		},

		_setPageLoading: function(bLoading, sText) {
			const oPage = this.byId("_IDGenPage1"); // your Page id
			if (!oPage) return;

			// Busy overlay (blocks UI)
			oPage.setBusyIndicatorDelay(0);
			oPage.setBusy(bLoading);

			if (oPage.setBusyIndicatorText) {
				oPage.setBusyIndicatorText(sText || "Loading...");
			}

			// Optional: fade whole page content
			oPage.toggleStyleClass("pageLoading", bLoading);
		},

		_withPageLoading: async function(sText, fnAsync) {
			this._setPageLoading(true, sText);

			try {
				const v = await fnAsync();
				return v;
			} finally {
				// small delay so fade doesn't flicker for fast calls
				setTimeout(() => this._setPageLoading(false), 120);
			}
		},

		onToggleTheme: function() {
			const oPage = this.byId("_IDGenPage1");
			const oBtn = this.byId("themeToggle");

			const isDark = oPage.hasStyleClass("darkPage");

			if (isDark) {
				oPage.removeStyleClass("darkPage");
				oPage.addStyleClass("lightPage");
				oBtn.setIcon("sap-icon://lightbulb"); // moon
			} else {
				oPage.removeStyleClass("lightPage");
				oPage.addStyleClass("darkPage");
				oBtn.setIcon("sap-icon://lightbulb"); // sun
			}
		},

		_applyDarkLightChartTheme: function(isLightMode) {

			const oView = this.getView();

			const axisColor = isLightMode ? "#1b2429" : "#eafcff";
			const bgColor = isLightMode ? "#cfd8dc" : "#1b2429";

			const charts = [
				oView.byId("chartActive"),
				oView.byId("chartDept"),
				oView.byId("chartLeave"),
				oView.byId("chartGender")
			];

			charts.forEach(chart => {
				if (chart) {
					chart.setVizProperties({
						plotArea: {
							background: {
								color: bgColor
							}
						},
						categoryAxis: {
							label: {
								color: axisColor
							},
							title: {
								color: axisColor
							}
						},
						valueAxis: {
							label: {
								color: axisColor
							},
							title: {
								color: axisColor
							}
						},
						legend: {
							label: {
								color: axisColor
							}
						}
					});
				}
			});
		},


		getTokensAsArray: function(multiInputId) {
			return this.byId(multiInputId)
				.getTokens()
				.map(t => t.getKey());
		},

		/* ============================================================
		   FILTER SEARCH
		============================================================ */
		onFilterSearch: async function() {

	const oUI = this.getView().getModel("ui");
    const bAIFormOpen = oUI.getProperty("/aiFormVisible");

	// clear immediately when Go is clicked
	this._clearAIPromptHtml();

    // ❌ If AI panel closed → skip AI refresh
    if (!bAIFormOpen) {
        console.log("AI panel closed → skip AI refresh");
    } else {
        // ✅ If open → reload AI prompt
        await this._refreshAIPromptFromOData();
    }

			return this._withPageLoading("Applying filters...", async () => {

				// // Clear + reload AI prompt from OData when user clicks Go (FilterBar search)
				// await this._refreshAIPromptFromOData();

				const oMonth = this.byId("monthFilter");
				const oYear = this.byId("yearFilter");

				const filters = {
					pillars: this._getTokens("pillarFilter"),
					companyCodes: this._getTokens("companyCodeFilter"),
					months: [oMonth.data("KEY")], // backend key
					years: [oYear.data("KEY")]
				};

				const aODataFilters = this._buildODataFilters(filters);

				this._fadeOutCharts();

				try {

					const [
						oKPI,
						oHC,
						oEmpCost,
						oBIK,
						oTotalCost
					] = await Promise.all([
						this._readOData("/KPISet", aODataFilters),
						this._readOData("/HCSet", aODataFilters),
						this._readOData("/EmployeeCostSet", aODataFilters),
						this._readOData("/BenefitKindSet", aODataFilters),
						this._readOData("/TotalCostSet", aODataFilters)
					]);

					const r = oKPI.results[0] || {};

					const safeArray = a => (Array.isArray(a) && a.length ? a : []);
					const oNewData = {
						kpi: {
							HeadCount: Number(r.Headcount || 0),
							TakeHomePay: Number(r.Takehomepay || 0),
							EmployeeCost: Number(r.Employeecost || 0),
							BenefitInKind: Number(r.Benefitinkind || 0),
							TotalCost: Number(r.Totalcost || 0)
						},

						hc: Array.isArray(oHC.results) ? oHC.results.map(r => ({
							month: r.Month,
							value: r.Value
						})) : [],

						employeeCost: Array.isArray(oEmpCost.results) ? oEmpCost.results.map(r => ({
							month: r.Month,
							amount: r.Amount
						})) : [],

						benefitKind: Array.isArray(oBIK.results) ? oBIK.results.map(r => ({
							month: r.Month,
							amount: r.Amount
						})) : [],

						totalCost: Array.isArray(oTotalCost.results) ? oTotalCost.results.map(r => ({
							month: r.Month,
							amount: r.Amount
						})) : []
					};


					["chartActive", "chartDept", "chartLeave", "chartGender"].forEach(id => {
						const c = this.byId(id);
						if (c) {
							c.getModel().refresh(true);
						}
					});

					// ✅ update KPI ONLY (do not overwrite with originalData)
					// this.oLocalModel.setProperty("/kpi", oNewData.kpi);
					// ✅ ALWAYS overwrite chart datasets
					this.oLocalModel.setData({
						kpi: oNewData.kpi,
						hc: oNewData.hc,
						employeeCost: oNewData.employeeCost,
						benefitKind: oNewData.benefitKind,
						totalCost: oNewData.totalCost,
						pillar: this.oLocalModel.getProperty("/pillar"),
						companyCode: this.oLocalModel.getProperty("/companyCode")
					});

					this._applyAutoScaleCharts(); // ✅ add this

					// 🔥 FORCE VizFrame refresh
					[
						"chartActive",
						"chartDept",
						"chartLeave",
						"chartGender"
					].forEach(id => this._resetVizFrame(id));


					// ✅ reload PREVIOUS KPI for trend (based on filtered month)
					const prev = this._getPreviousPeriod(
						oYear.data("KEY"),
						oMonth.data("KEY")
					);

					const prevRes = await this._readOData("/KPISet", this._buildODataFilters({
						pillars: filters.pillars,
						companyCodes: filters.companyCodes,
						months: [prev.Month],
						years: [prev.Year]
					}));

					const p = prevRes.results[0] || {};

					this._previousKpi = {
						HeadCount: Number(p.Headcount || 0),
						TakeHomePay: Number(p.Takehomepay || 0),
						EmployeeCost: Number(p.Employeecost || 0),
						BenefitInKind: Number(p.Benefitinkind || 0),
						TotalCost: Number(p.Totalcost || 0)
					};

					// ✅ apply trend + animate
					this._applyKpiTrend(oNewData.kpi);
					this._startKpiCountUp();

					// ✔ restore displayed month name
					this._restoreMonthText();


					setTimeout(() => this._fadeInCharts(), 50);

				} catch (err) {
					console.error("Filter error:", err);
					sap.m.MessageToast.show("Error applying filters");
				}
			});


		},

		/* ============================================================
		   RESTORE MONTH TEXT AFTER FILTERING
		============================================================ */
		_restoreMonthText: function() {

			const oMonth = this.byId("monthFilter");
			const key = oMonth.data("KEY");

			this._readPromise("/MonthVHSet").then(res => {
				const m = res.results.find(r => r.Month === key);
				if (m) oMonth.setValue(m.MonthText);
			});
		},

		/* ======================================================
		   Promise wrapper for OData reads
		====================================================== */
		_readPromise: function(path) {
			return new Promise((resolve, reject) => {
				this.oOData.read(path, {
					success: resolve,
					error: reject
				});
			});
		},

		/* ============================================================
		   ODATA FILTER BUILDER
		============================================================ */
		_readOData: function(sPath, aFilters) {
			return new Promise((resolve, reject) => {
				this.oOData.read(sPath, {
					filters: aFilters,
					success: resolve,
					error: reject
				});
			});
		},

		_buildODataFilters: function(filters) {

			const a = [];

			// Pillar → mapped to backend field Pillar
			if (filters.pillars.length > 0) {
				filters.pillars.forEach(p => {
					a.push(new sap.ui.model.Filter("Pillar", sap.ui.model.FilterOperator.EQ, p));
				});
			}

			// Company Code → mapped to backend field CompanyCode
			if (filters.companyCodes.length > 0) {
				filters.companyCodes.forEach(c => {
					a.push(new sap.ui.model.Filter("Companycode", sap.ui.model.FilterOperator.EQ, c));
				});
			}

			// // Months
			// if (filters.months.length > 0) {
			// 	filters.months.forEach(m => {
			// 		a.push(new sap.ui.model.Filter("Month", sap.ui.model.FilterOperator.EQ, m));
			// 	});
			// }

			// Months (Month is Edm.Byte -> must be Number, no leading zero)
			if (filters.months.length > 0) {
				filters.months.forEach(m => {
					a.push(new sap.ui.model.Filter(
						"Month",
						sap.ui.model.FilterOperator.EQ,
						Number(m) // ✅ "01" -> 1
					));
				});
			}
			// Years
			if (filters.years.length > 0) {
				filters.years.forEach(y => {
					a.push(new sap.ui.model.Filter("Year", sap.ui.model.FilterOperator.EQ, y));
				});
			}

			return a;
		},

		// 🔹 PILLAR ValueHelp
		onPillarValueHelp: function(oEvent) {
			ValueHelp.openVH(
				this.byId("pillarFilter"), // MultiInput control
				this.oOData, {
					// this.oLocalModel, // ✔ Correct model
					// {
					title: "Select Pillar",
					entitySet: "/PillarSet",
					keyField: "Key",
					textField: "Name"
				}
			);
		},

		// 🔹 COMPANY CODE ValueHelp
		// onCompanyValueHelp: function(oEvent) {
		// 	ValueHelp.openVH(
		// 		this.byId("companyCodeFilter"),
		// 		this.oOData, {
		// 			// this.oLocalModel, // ✔ Correct model
		// 			// {
		// 			title: "Select Company Code",
		// 			entitySet: "/CompanyCodeSet",
		// 			keyField: "Key",
		// 			textField: "Name"
		// 		}
		// 	);
		// },
		onCompanyValueHelp: function() {
			const aPillars = this._getTokens("pillarFilter"); // e.g. ["MNG"]
			const oOData = this.oOData;

			// If no pillar selected -> show all company codes
			if (!aPillars || aPillars.length === 0) {
				ValueHelp.openVH(
					this.byId("companyCodeFilter"),
					this.oOData, {
						title: "Select Company Code",
						entitySet: "/CompanyCodeSet",
						keyField: "Key",
						textField: "Name"
					}
				);
				return;
			}

			// Build: (Pillar eq 'MNG' or Pillar eq 'XXX')
			const sFilter = aPillars
				.map(p => `Pillar eq '${String(p).replace(/'/g, "''")}'`) // escape single quotes
				.join(" or ");

			oOData.read("/CompanyCodeSet", {
				urlParameters: {
					"$filter": `(${sFilter})`,
					"$top": "200" // optional
				},
				success: (oData) => {
					const aItems = (oData.results || []).map(r => ({
						Key: r.Key,
						Name: r.Name
					}));

					ValueHelp.openStaticVH(
						this.byId("companyCodeFilter"),
						aItems, {
							title: "Select Company Code",
							keyField: "Key",
							textField: "Name"
						}
					);
				},
				error: (e) => {
					console.error("CompanyCode VH error:", e);
					sap.m.MessageToast.show("Failed to load Company Codes");
				}
			});
		},







		_getTokens: function(id) {
			return this.byId(id).getTokens().map(t => t.getKey());
		},

		// _initChartAnimations: function () {

		//   const oChartConfigs = {
		//     chartActive: {
		//       tooltip: ["#,##0"],       // Head Count
		//       label:   ["#,##0"],       // show exact HC
		//       showLabel: true
		//     },

		//     // ✅ Cost charts -> show label in Millions
		//     chartDept: {
		//       tooltip: ["IDR #,##0"],
		//       label:   ["#,##0,,M"],    // millions
		//       showLabel: true
		//     },
		//     chartLeave: {
		//       tooltip: ["IDR #,##0"],
		//       label:   ["#,##0,,M"],
		//       showLabel: true
		//     },
		//     chartGender: {
		//       tooltip: ["IDR #,##0"],
		//       label:   ["#,##0,,M"],
		//       showLabel: true
		//     }
		//   };

		//   Object.keys(oChartConfigs).forEach(id => {
		//     const c = this.byId(id);
		//     if (!c) return;

		//     const cfg = oChartConfigs[id];

		//     c.setVizProperties({
		//       plotArea: {
		//         animation: {
		//           dataLoading: true,
		//           dataUpdating: true,
		//           resizing: true
		//         },
		//         dataLabel: {
		//           visible: cfg.showLabel,
		//           formatString: cfg.label
		//         }
		//       },
		//       tooltip: {
		//         visible: true,
		//         formatString: cfg.tooltip
		//       },
		//       interaction: {
		//         behaviorType: "datapoint",
		//         selectability: { mode: "NONE" } // hover only, no click needed
		//       }
		//     });
		//   });
		// },
		_initChartAnimations: function() {
			// only base animation settings here (no fixed M)
			["chartActive", "chartDept", "chartLeave", "chartGender"].forEach((id) => {
				const oChart = this.byId(id);
				if (!oChart) return;

				oChart.setVizProperties({
					plotArea: {
						animation: {
							dataLoading: true,
							dataUpdating: true,
							resizing: true
						}
					},
					interaction: {
						behaviorType: "datapoint",
						selectability: {
							mode: "NONE"
						}
					}
				});
			});

			// Apply dynamic K/M/B formatting (will work once model has data)
			this._applyAutoScaleCharts();
		},



		onMonthValueHelp: function() {
			ValueHelp.openSingleVH(
				this.byId("monthFilter"),
				this.oOData, {
					title: "Select Month",
					entitySet: "/MonthVHSet",
					keyField: "Month",
					textField: "MonthText"
				}
			);
		},

		onYearValueHelp: function() {
			ValueHelp.openSingleVH(
				this.byId("yearFilter"),
				this.oOData, {
					title: "Select Year",
					entitySet: "/YearVHSet",
					keyField: "Year",
					textField: "Year"
				}
			);
		},

		_loadDefaultMonthYear: async function() {

			const monthPromise = this._readPromise("/MonthVHSet");
			const yearPromise = this._readPromise("/YearVHSet");

			const [m, y] = await Promise.all([monthPromise, yearPromise]);

			const monthDef = m.results.find(r => r.IsDefault);
			const yearDef = y.results.find(r => r.IsDefault);

			const oMonth = this.byId("monthFilter");
			const oYear = this.byId("yearFilter");

			// ⭐ Always display month name, not number
			if (monthDef) {
				oMonth.setValue(monthDef.MonthText); // e.g., "December"
				oMonth.data("KEY", monthDef.Month); // backend key e.g., "12"
			}

			if (yearDef) {
				oYear.setValue(yearDef.Year); // Displays year normally
				oYear.data("KEY", yearDef.Year);
			}
		},

		_formatShortNumber: function(num) {
			if (num === null || num === undefined) return "0";

			const n = Number(num);
			if (n >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, "") + "B";
			if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
			if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K";

			return n.toLocaleString();
		},

		/* ============================================================
		   CURRENCY FORMATTERS
		============================================================ */
		_formatCurrencyShort: function(num, currency = "IDR") {
			if (num === null || num === undefined) return `${currency} 0`;

			const n = Number(num);
			let short;

			if (n >= 1e9) short = (n / 1e9).toFixed(1).replace(/\.0$/, "") + "B";
			else if (n >= 1e6) short = (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
			else if (n >= 1e3) short = (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
			else short = n.toLocaleString();

			return `${currency} ${short}`;
		},

		_formatCurrencyFull: function(num, currency = "IDR") {
			if (num === null || num === undefined) return `${currency} 0`;
			return `${currency} ${Number(num).toLocaleString()}`;
		},

		_getChartTooltipFormat: function() {
			return [
				"IDR #,##0", // Amount
				"#,##0" // HC
			];
		},

		_startKpiHeartbeat: function() {

			// 🔴 Prevent duplicate timers
			if (this._kpiHeartbeatTimer) {
				clearInterval(this._kpiHeartbeatTimer);
			}

			const aKpiIds = [
				"kpiHC",
				"kpiTHP",
				"kpiEmpCost",
				"kpiBIK",
				"kpiTC"
			];

			this._kpiHeartbeatTimer = setInterval(() => {
				aKpiIds.forEach(id => {
					const oText = this.byId(id);
					if (!oText) return;

					oText
						.removeStyleClass("kpiHeartbeat"); // reset
					void oText.getDomRef()?.offsetWidth; // force reflow
					oText.addStyleClass("kpiHeartbeat");
				});
			}, 2000); // ❤️ every 2 seconds
		},

		// _calculateTrend: function(current, previous) {
		// 	if (!previous || previous === current) {
		// 		return {
		// 			text: "→ 0.0% vs previous month",
		// 			state: "neutral"
		// 		};
		// 	}

		// 	const diff = ((current - previous) / previous) * 100;
		// 	const sign = diff > 0 ? "▲" : "▼";

		// 	return {
		// 		text: `${sign} ${Math.abs(diff).toFixed(1)}% vs previous month`,
		// 		state: diff > 0 ? "up" : "down"
		// 	};
		// },

		_calculateTrend: function(current, previous) {
			if (!previous || previous === current) {
				return {
					text: "0.0% vs previous month",
					state: "neutral"
				};
			}

			const diff = ((current - previous) / previous) * 100;

			return {
				text: `${Math.abs(diff).toFixed(1)}% vs previous month`,
				state: diff > 0 ? "up" : "down"
			};
		},


		// _applyKpiTrend: function(currentKpi) {

		// 	const prev = this._previousKpi || currentKpi; // 👈 fallback to itself

		// 	const apply = (value, prevValue, trendTextId) => {
		// 		const trend = this._calculateTrend(value, prevValue);
		// 		const oText = this.byId(trendTextId);

		// 		if (!oText) return;

		// 		oText.setText(trend.text);
		// 		oText.removeStyleClass("up down neutral");
		// 		oText.addStyleClass(trend.state);
		// 	};

		// 	// Apply trends
		// 	apply(currentKpi.HeadCount, prev.HeadCount, "kpiHCTrend");
		// 	apply(currentKpi.TakeHomePay, prev.TakeHomePay, "kpiTHPTrend");
		// 	apply(currentKpi.EmployeeCost, prev.EmployeeCost, "kpiEmpCostTrend");
		// 	apply(currentKpi.BenefitInKind, prev.BenefitInKind, "kpiBIKTrend");
		// 	apply(currentKpi.TotalCost, prev.TotalCost, "kpiTCTrend");

		// 	// Save for next comparison
		// 	this._previousKpi = {
		// 		...currentKpi
		// 	};
		// },

		_applyKpiTrend: function(currentKpi) {
			const prev = this._previousKpi || currentKpi;

			const apply = (value, prevValue, trendTextId) => {
				const trend = this._calculateTrend(value, prevValue);
				const oText = this.byId(trendTextId);
				if (!oText) return;

				oText.setText(trend.text);

				// keep classes (optional, good for debugging)
				oText.removeStyleClass("up down neutral");
				oText.addStyleClass(trend.state);

				// ✅ FORCE color (works even if theme overrides CSS)
				const sColor =
					trend.state === "up" ? "#22c55e" :
					trend.state === "down" ? "#ef4444" :
					"#9ca3af";

				// store so it survives re-render
				oText.data("__trendColor", sColor);

				// apply now if DOM exists
				const dom = oText.getDomRef();
				if (dom) dom.style.color = sColor;

				// apply again after any re-render (attach only once)
				if (!oText.__trendColorDelegateAttached) {
					oText.__trendColorDelegateAttached = true;
					oText.addEventDelegate({
						onAfterRendering: function() {
							const c = oText.data("__trendColor");
							const d = oText.getDomRef();
							if (d && c) d.style.color = c;
						}
					});
				}
			};

			apply(currentKpi.HeadCount, prev.HeadCount, "kpiHCTrend");
			apply(currentKpi.TakeHomePay, prev.TakeHomePay, "kpiTHPTrend");
			apply(currentKpi.EmployeeCost, prev.EmployeeCost, "kpiEmpCostTrend");
			apply(currentKpi.BenefitInKind, prev.BenefitInKind, "kpiBIKTrend");
			apply(currentKpi.TotalCost, prev.TotalCost, "kpiTCTrend");

			this._previousKpi = {
				...currentKpi
			};
		},


		// _getPreviousPeriod: function(year, month) {
		// 	let y = Number(year);
		// 	let m = Number(month);

		// 	if (m === 1) {
		// 		m = 12;
		// 		y -= 1;
		// 	} else {
		// 		m -= 1;
		// 	}

		// 	return {
		// 		Year: String(y),
		// 		Month: String(m).padStart(2, "0")
		// 	};
		// },

		_getPreviousPeriod: function(year, month) {
			let y = Number(year);
			let m = Number(month);

			if (m === 1) {
				m = 12;
				y -= 1;
			} else {
				m -= 1;
			}

			return {
				Year: String(y),
				Month: String(m) // ✅ no padStart
			};
		},

		_buildInitialKpiFilters: function() {

			const oMonth = this.byId("monthFilter");
			const oYear = this.byId("yearFilter");

			return this._buildODataFilters({
				pillars: [],
				companyCodes: [],
				months: [oMonth.data("KEY")],
				years: [oYear.data("KEY")]
			});
		},

		// _resetVizFrame: function (sId) {
		//   const oViz = this.byId(sId);
		//   if (!oViz) return;

		//   const oDataset = oViz.getDataset();
		//   if (!oDataset) return;

		//   oViz.removeAllFeeds();
		//   oViz.setDataset(null);

		//   setTimeout(() => {
		//     oViz.setDataset(oDataset);

		//     const isHC = sId === "chartActive";
		//     const labelFmt = isHC ? ["#,##0"] : ["#,##0,,M"]; // ✅ costs in millions

		//     oViz.setVizProperties({
		//       plotArea: {
		//         dataLabel: {
		//           visible: true,
		//           formatString: labelFmt
		//         }
		//       },
		//       tooltip: { visible: true },
		//       interaction: {
		//         behaviorType: "datapoint",
		//         selectability: { mode: "NONE" }
		//       }
		//     });

		//   }, 0);
		// },
		// _resetVizFrame: function (sId) {
		//   const oViz = this.byId(sId);
		//   if (!oViz) return;

		//   const oDataset = oViz.getDataset();
		//   if (!oDataset) return;

		//   oViz.removeAllFeeds();
		//   oViz.setDataset(null);

		//   setTimeout(() => {
		//     oViz.setDataset(oDataset);

		//     const isHC = sId === "chartActive";
		//     const fmt = isHC ? ["#,##0"] : ["#,##0.0,,M"];
		//     const axisTitle = isHC ? "HC" : "Amount (Million)";

		//     oViz.setVizProperties({
		//       plotArea: {
		//         dataLabel: {
		//           visible: true,
		//           formatString: fmt
		//         }
		//       },
		//       valueAxis: {
		//         title: {
		//           visible: true,
		//           text: axisTitle
		//         }
		//       },
		//       tooltip: {
		//         visible: true,
		//         formatString: fmt
		//       },
		//       interaction: {
		//         behaviorType: "datapoint",
		//         selectability: { mode: "NONE" }
		//       }
		//     });
		//   }, 0);
		// },
		_resetVizFrame: function(sId) {
			const oViz = this.byId(sId);
			if (!oViz) return;

			const oDataset = oViz.getDataset();
			if (!oDataset) return;

			// Detach previous handler (avoid multiple attach)
			if (oViz.__onRenderCompleteReset) {
				oViz.detachRenderComplete(oViz.__onRenderCompleteReset);
				oViz.__onRenderCompleteReset = null;
			}

			// Attach one-time renderComplete to apply scaling AFTER Viz renders
			oViz.__onRenderCompleteReset = () => {
				// apply label + tooltip + axis title dynamically
				this._applyAutoScaleCharts();

				// detach so it runs only once per reset
				oViz.detachRenderComplete(oViz.__onRenderCompleteReset);
				oViz.__onRenderCompleteReset = null;
			};
			oViz.attachRenderComplete(oViz.__onRenderCompleteReset);

			// Reset dataset (DO NOT remove feeds)
			oViz.setDataset(null);

			setTimeout(() => {
				oViz.setDataset(oDataset);

				// IMPORTANT:
				// no oViz.rerender()
				// no oViz.setDataset(null) again
			}, 0);
		},


		_getMaxAbsFromModelPath: function(sPath, sField) {
			const aData = this.oLocalModel.getProperty(sPath) || [];
			let max = 0;

			aData.forEach(o => {
				const v = Number(o && o[sField]);
				if (!isNaN(v)) max = Math.max(max, Math.abs(v));
			});

			return max;
		},

		_getKmbCfg: function(maxAbs) {
			//   if (maxAbs >= 1e9)  return { div: 1e9, suffix: "B", axisTitle: "Amount\n(Billion)",  legendText: "Amount\n(Billion)" };
			//   if (maxAbs >= 1e6)  return { div: 1e6, suffix: "M", axisTitle: "Amount\n(Million)",  legendText: "Amount\n(Million)" };
			//   if (maxAbs >= 1e3)  return { div: 1e3, suffix: "K", axisTitle: "Amount\n(Thousand)", legendText: "Amount\n(Thousand)" };
			if (maxAbs >= 1e9) return {
				div: 1e9,
				suffix: "B",
				axisTitle: "Amount\n(Billion)",
				legendText: "Amount\n(Billion)"
			};
			if (maxAbs >= 1e6) return {
				div: 1e6,
				suffix: "M",
				axisTitle: "Amount\n(Million)",
				legendText: "Amount\n(Million)"
			};
			if (maxAbs >= 1e3) return {
				div: 1e3,
				suffix: "K",
				axisTitle: "Amount\n(Thousand)",
				legendText: "Amount\n(Thousand)"
			};
			return {
				div: 1,
				suffix: "",
				axisTitle: "Amount",
				legendText: "Amount"
			};
		},


		// _applyChartFormat: function (chartId, sFmtKey, showLabel, axisTitle) {
		//   const oChart = this.byId(chartId);
		//   if (!oChart) return;

		//   oChart.setVizProperties({
		//     legend: {                      // ✅ TOP LEVEL (correct)
		//       visible: false
		//     },

		//     plotArea: {                    // ✅ plotArea only for labels/plot settings
		//       dataLabel: {
		//         visible: !!showLabel,
		//         formatString: [sFmtKey],
		//         style: { fontSize: "10px" }
		//       }
		//     },

		//     tooltip: {
		//       visible: true,
		//       formatString: [sFmtKey]
		//     },

		//     valueAxis: {
		//       scale: { auto: false },
		//       label: { formatString: [sFmtKey] },
		//       title: { visible: true, text: axisTitle }
		//     }
		//   });

		//   // ✅ force apply (sometimes Viz keeps old legend)
		//   setTimeout(() => oChart.rerender(), 0);
		// },

		// _applyChartFormat: function (chartId, sLabelFmtKey, showLabel, axisTitle) {
		//   const oChart = this.byId(chartId);
		//   if (!oChart) return;

		//   oChart.setVizProperties({
		//     legend: {
		//       visible: false
		//     },

		//     plotArea: {
		//       dataLabel: {
		//         visible: !!showLabel,
		//         formatString: [sLabelFmtKey], // ✅ K / M / B
		//         style: { fontSize: "10px" }
		//       }
		//     },

		//     tooltip: {
		//       visible: true,
		//       formatString: ["IDR #,##0"]   // ✅ FULL currency value
		//     },

		//     valueAxis: {
		//       scale: { auto: false },
		//       label: { formatString: [sLabelFmtKey] }, // ✅ K / M / B
		//       title: { visible: true, text: axisTitle }
		//     }
		//   });
		// },

		_applyChartFormat: function(chartId, sLabelFmtKey, showLabel, axisTitle) {
			const oChart = this.byId(chartId);
			if (!oChart) return;

			const bIsHC = (chartId === "chartActive");

			oChart.setVizProperties({
				legend: {
					visible: false
				},

				plotArea: {
					dataLabel: {
						visible: !!showLabel,
						formatString: [sLabelFmtKey], // K / M / B (or plain for HC)
						style: {
							fontSize: "10px"
						}
					}
				},

				// ✅ Tooltip: HC no currency, Cost charts currency
				tooltip: {
					visible: true,
					formatString: [bIsHC ? "#,##0" : "IDR #,##0"]
				},

				valueAxis: {
					scale: {
						auto: false
					},
					label: {
						formatString: [sLabelFmtKey]
					},
					title: {
						visible: true,
						text: axisTitle
					}
				}
			});
		},


		_applyAutoScaleCharts: function() {
			//   // HC
			//   const hcCfg = { div: 1, suffix: "", axisTitle: "HC" };
			//   const hcKey = `__FMT_HC__${hcCfg.div}${hcCfg.suffix}`;
			//   this._registerKmbFormatter(hcKey, hcCfg);
			//   this._applyChartFormat("chartActive", hcKey, true, "HC");

			// ✅ Head Count (NO currency)
			const hcKey = "__FMT_HC__PLAIN__";

			if (!this._fmtRegistered[hcKey]) {
				this._chartFormatter.registerCustomFormatter(hcKey, function(v) {
					const n = Number(v);
					return isFinite(n) ? n.toLocaleString() : "";
				});
				this._fmtRegistered[hcKey] = true;
			}

			this._applyChartFormat("chartActive", hcKey, true, "HC");

			// Employee Cost
			const maxDept = this._getMaxAbsFromModelPath("/employeeCost", "amount");
			const cfgDept = this._getKmbCfg(maxDept);
			const deptKey = `__FMT_chartDept__${cfgDept.div}${cfgDept.suffix}`;
			this._registerKmbFormatter(deptKey, cfgDept);
			const legendTitle = cfgDept.axisTitle; // "Amount\n(Million)"
			const axisTitle = legendTitle.replace("\n", " "); // "Amount (Million)"

			this._applyChartFormat("chartDept", deptKey, true, axisTitle);
			//   this._applyChartFormat("chartDept", deptKey, true, cfgDept.axisTitle);
			//   this._applyChartFormat("chartDept", deptKey, true, axisTitleDept, ["IDR #,##0"]); // or 
			// ✅ legend text (measure name)
			// this._setMeasureName("chartDept", cfgDept.axisTitle);   // "Amount (Billion)" etc
			// this._rebindFeeds("chartDept", cfgDept.axisTitle);      // ✅ prevents 50014

			// Benefit In Kind
			const maxLeave = this._getMaxAbsFromModelPath("/benefitKind", "amount");
			const cfgLeave = this._getKmbCfg(maxLeave);
			const leaveKey = `__FMT_chartLeave__${cfgLeave.div}${cfgLeave.suffix}`;
			this._registerKmbFormatter(leaveKey, cfgLeave);
			this._applyChartFormat("chartLeave", leaveKey, true, cfgLeave.axisTitle);
			// this._applyChartFormat("chartLeave", leaveKey, true, axisTitleLeave, ["IDR #,##0"]); // or 
			// this._setMeasureName("chartLeave", cfgLeave.axisTitle);
			// this._rebindFeeds("chartLeave", cfgLeave.axisTitle);

			// Total Cost
			const maxGender = this._getMaxAbsFromModelPath("/totalCost", "amount");
			const cfgGender = this._getKmbCfg(maxGender);
			const genderKey = `__FMT_chartGender__${cfgGender.div}${cfgGender.suffix}`;
			this._registerKmbFormatter(genderKey, cfgGender);
			this._applyChartFormat("chartGender", genderKey, true, cfgGender.axisTitle);
			// this._applyChartFormat("chartGender", genderKey, true, axisTitleGender, ["IDR #,##0"]); // or 
			// this._setMeasureName("chartGender", cfgGender.axisTitle);
			// this._rebindFeeds("chartGender", cfgGender.axisTitle);  
		},


		_registerKmbFormatter: function(sKey, oCfg) {
			if (this._fmtRegistered[sKey]) return;

			const div = oCfg.div || 1;
			const suffix = oCfg.suffix || "";

			this._chartFormatter.registerCustomFormatter(sKey, function(v) {
				const n = Number(v);
				if (!isFinite(n)) return "";

				if (div === 1) {
					return n.toLocaleString();
				}

				// 1 decimal, remove trailing .0  => 169.5B
				const scaled = Math.round((n / div) * 10) / 10; // one decimal rounding
				let txt = scaled.toLocaleString(undefined, {
					maximumFractionDigits: 1,
					minimumFractionDigits: 0
				});

				// If locale uses comma decimal, this regex won't remove ",0".
				// So remove both ".0" and ",0"
				txt = txt.replace(/([.,])0$/, "");

				return txt + suffix;
			});

			this._fmtRegistered[sKey] = true;
		},


		_setMeasureName: function(chartId, sNewName) {
			const oChart = this.byId(chartId);
			if (!oChart) return;

			const oDataset = oChart.getDataset();
			if (!oDataset || !oDataset.getMeasures) return;

			const aMeasures = oDataset.getMeasures() || [];
			if (!aMeasures.length) return;

			aMeasures[0].setName(sNewName); // your charts have 1 measure
		},

		_rebindFeeds: function(chartId, sMeasureName) {
			const oChart = this.byId(chartId);
			if (!oChart) return;

			// keep current categoryAxis dimension (usually "Month")
			let aDimVals = ["Month"];
			const aFeeds = oChart.getFeeds ? (oChart.getFeeds() || []) : [];
			const oCat = aFeeds.find(f => f.getUid && f.getUid() === "categoryAxis");
			if (oCat && oCat.getValues) {
				const v = oCat.getValues();
				aDimVals = Array.isArray(v) ? v : [v];
			}

			// ✅ important: rebuild feeds to avoid “more data containers”
			oChart.removeAllFeeds();
			oChart.addFeed(new FeedItem({
				uid: "valueAxis",
				type: "Measure",
				values: [sMeasureName]
			}));
			oChart.addFeed(new FeedItem({
				uid: "categoryAxis",
				type: "Dimension",
				values: aDimVals
			}));
		},


		/**
		 * AI Payroll button handler
		 * - Opens the AI Payroll panel
		 * - Reads default prompt text from OData
		 * - Fills TextArea id="aiPrompt"
		 */

// onAIPayrollDashboardPress: async function () {
// 	const oUI = this.getView().getModel("ui");
// 	const bVisible = !!oUI.getProperty("/aiFormVisible");

// 	if (bVisible) {
// 		oUI.setProperty("/aiFormVisible", false);
// 		return;
// 	}

// 	oUI.setProperty("/aiFormVisible", true);

// 	try {
// 		const oRes = await this._readAIPromptOData();
// 		const oRow = (oRes && oRes.results && oRes.results[0]) ? oRes.results[0] : null;

// 		const sHtml = oRow ? (oRow.PromptText || oRow.PromptHtml || "") : "";
// 		oUI.setProperty("/aiPromptHtml", sHtml);
// 	} catch (e) {
// 		oUI.setProperty("/aiPromptHtml", "");
// 		sap.m.MessageToast.show("Could not load AI insight from OData");
// 		console.error("AIPrompt OData read failed", e);
// 	}

// 	setTimeout(() => {
// 		const dom = this.byId("aiFormPanel")?.getDomRef();
// 		dom?.scrollIntoView({
// 			behavior: "smooth",
// 			block: "start"
// 		});
// 	}, 0);
// },

onAIPayrollDashboardPress: async function () {
    const oUI = this.getView().getModel("ui");
    const bVisible = !!oUI.getProperty("/aiFormVisible");

    if (bVisible) {
        this._clearAIPromptHtml();
        oUI.setProperty("/aiFormVisible", false);
        return;
    }

    oUI.setProperty("/aiFormVisible", true);
    this._clearAIPromptHtml();

    try {
        const oRes = await this._readAIPromptOData();
        const oRow = (oRes && oRes.results && oRes.results[0]) ? oRes.results[0] : null;
        const sHtml = oRow ? (oRow.PromptText || oRow.PromptHtml || "") : "";

        oUI.setProperty("/aiPromptHtml", sHtml);
        oUI.updateBindings(true);
    } catch (e) {
        this._clearAIPromptHtml();
        sap.m.MessageToast.show("Could not load AI insight from OData");
        console.error("AIPrompt OData read failed", e);
    }

    setTimeout(() => {
        const dom = this.byId("aiFormPanel")?.getDomRef();
        dom?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 0);
},

		onToggleAIPayrollForm: function() {
			const oUI = this.getView().getModel("ui");
			const b = !!oUI.getProperty("/aiFormVisible");
			oUI.setProperty("/aiFormVisible", !b);

			// optional: scroll to form when opening
			if (!b) {
				setTimeout(() => {
					const dom = this.byId("aiFormPanel")?.getDomRef();
					dom?.scrollIntoView({
						behavior: "smooth",
						block: "start"
					});
				}, 0);
			}
		},

		// onRunAIPayrollAnalysis: function() {
		// 	const sPrompt = this.byId("aiPrompt")?.getValue() || "";
		// 	sap.m.MessageToast.show("Run clicked. Prompt: " + sPrompt);
		// 	// TODO: call your backend/AI service here
		// },
onRunAIPayrollAnalysis: function() {
	const sPrompt = this.getView().getModel("ui").getProperty("/aiPromptHtml") || "";
	sap.m.MessageToast.show("Run clicked.");
	// TODO: call backend with sPrompt if needed
},		

// _refreshAIPromptFromOData: async function () {
// 	const oUI = this.getView().getModel("ui");
// 	oUI.setProperty("/aiPromptHtml", "");

// 	try {
// 		const oRes = await this._readAIPromptOData();
// 		const oRow = (oRes && oRes.results && oRes.results[0]) ? oRes.results[0] : null;

// 		const sHtml = oRow ? (oRow.PromptText || oRow.PromptHtml || "") : "";
// 		oUI.setProperty("/aiPromptHtml", sHtml);
// 	} catch (e) {
// 		oUI.setProperty("/aiPromptHtml", "");
// 		sap.m.MessageToast.show("Could not load AI prompt from OData");
// 		console.error("AIPromptSet OData read failed", e);
// 	}
// },

_refreshAIPromptFromOData: async function () {
    const oUI = this.getView().getModel("ui");

    this._clearAIPromptHtml();

    try {
        const oRes = await this._readAIPromptOData();
        const oRow = (oRes && oRes.results && oRes.results[0]) ? oRes.results[0] : null;
        const sHtml = oRow ? (oRow.PromptText || oRow.PromptHtml || "") : "";

        oUI.setProperty("/aiPromptHtml", sHtml);
        oUI.updateBindings(true);
    } catch (e) {
        this._clearAIPromptHtml();
        sap.m.MessageToast.show("Could not load AI prompt from OData");
        console.error("AIPromptSet OData read failed", e);
    }
},

_getCurrentDashboardFilters: function () {
			const oMonth = this.byId("monthFilter");
			const oYear = this.byId("yearFilter");

			return {
				pillars: this._getTokens("pillarFilter"),
				companyCodes: this._getTokens("companyCodeFilter"),
				months: [String(oMonth.data("KEY") || "")],
				years: [String(oYear.data("KEY") || "")]
			};
		},

		// _buildAIPromptFilters: function () {
		// 	const oFilters = this._getCurrentDashboardFilters();
		// 	const a = [];

		// 	oFilters.pillars.forEach((p) => {
		// 		a.push(new sap.ui.model.Filter("Pillar", sap.ui.model.FilterOperator.EQ, String(p)));
		// 	});

		// 	oFilters.companyCodes.forEach((c) => {
		// 		a.push(new sap.ui.model.Filter("Companycode", sap.ui.model.FilterOperator.EQ, String(c)));
		// 	});

		// 	oFilters.months.forEach((m) => {
		// 		a.push(new sap.ui.model.Filter("Month", sap.ui.model.FilterOperator.EQ, Number(m)));
		// 	});

		// 	oFilters.years.forEach((y) => {
		// 		a.push(new sap.ui.model.Filter("Year", sap.ui.model.FilterOperator.EQ, String(y)));
		// 	});

		// 	return a;
		// },

_buildAIPromptFilters: function () {
    const oFilters = this._getCurrentDashboardFilters();
    const a = [];

    if (oFilters.pillars.length > 0) {
        a.push(new sap.ui.model.Filter({
            filters: oFilters.pillars.map(p =>
                new sap.ui.model.Filter("Pillar", sap.ui.model.FilterOperator.EQ, String(p))
            ),
            and: false
        }));
    }

    if (oFilters.companyCodes.length > 0) {
        a.push(new sap.ui.model.Filter({
            filters: oFilters.companyCodes.map(c =>
                new sap.ui.model.Filter("Companycode", sap.ui.model.FilterOperator.EQ, String(c))
            ),
            and: false
        }));
    }

    if (oFilters.months.length > 0) {
        a.push(new sap.ui.model.Filter({
            filters: oFilters.months
                .filter(m => m !== "")
                .map(m => new sap.ui.model.Filter("Month", sap.ui.model.FilterOperator.EQ, Number(m))),
            and: false
        }));
    }

    if (oFilters.years.length > 0) {
        a.push(new sap.ui.model.Filter({
            filters: oFilters.years
                .filter(y => y !== "")
                .map(y => new sap.ui.model.Filter("Year", sap.ui.model.FilterOperator.EQ, String(y))),
            and: false
        }));
    }

    return a;
},

// 		_buildAIPromptFilterString: function () {
// 	const oFilters = this._getCurrentDashboardFilters();
// 	const aParts = [];

// 	oFilters.months.forEach((m) => {
// 		if (m !== "") {
// 			aParts.push(`Month eq ${Number(m)}`);
// 		}
// 	});

// 	oFilters.years.forEach((y) => {
// 		if (y !== "") {
// 			aParts.push(`Year eq '${String(y).replace(/'/g, "''")}'`);
// 		}
// 	});

// 	oFilters.pillars.forEach((p) => {
// 		if (p !== "") {
// 			aParts.push(`Pillar eq '${String(p).replace(/'/g, "''")}'`);
// 		}
// 	});

// 	oFilters.companyCodes.forEach((c) => {
// 		if (c !== "") {
// 			aParts.push(`Companycode eq '${String(c).replace(/'/g, "''")}'`);
// 		}
// 	});

// 	return aParts.join(" and ");
// },

_buildAIPromptFilterString: function () {
    const oFilters = this._getCurrentDashboardFilters();
    const aParts = [];

    if (oFilters.months.length > 0) {
        const sMonths = oFilters.months
            .filter(m => m !== "")
            .map(m => `Month eq ${Number(m)}`)
            .join(" or ");
        if (sMonths) {
            aParts.push(`(${sMonths})`);
        }
    }

    if (oFilters.years.length > 0) {
        const sYears = oFilters.years
            .filter(y => y !== "")
            .map(y => `Year eq '${String(y).replace(/'/g, "''")}'`)
            .join(" or ");
        if (sYears) {
            aParts.push(`(${sYears})`);
        }
    }

    if (oFilters.pillars.length > 0) {
        const sPillars = oFilters.pillars
            .filter(p => p !== "")
            .map(p => `Pillar eq '${String(p).replace(/'/g, "''")}'`)
            .join(" or ");
        if (sPillars) {
            aParts.push(`(${sPillars})`);
        }
    }

    if (oFilters.companyCodes.length > 0) {
        const sCompanyCodes = oFilters.companyCodes
            .filter(c => c !== "")
            .map(c => `Companycode eq '${String(c).replace(/'/g, "''")}'`)
            .join(" or ");
        if (sCompanyCodes) {
            aParts.push(`(${sCompanyCodes})`);
        }
    }

    return aParts.join(" and ");
},

// _readAIPromptOData: function () {
// 	return new Promise((resolve, reject) => {
// 		const sFilter = this._buildAIPromptFilterString();

// 		this.oOData.read("/AIPromptSet", {
// 			urlParameters: sFilter ? {
// 				"$filter": sFilter
// 			} : {},
// 			success: resolve,
// 			error: reject
// 		});
// 	});
// },

_readAIPromptOData: function () {
    return new Promise((resolve, reject) => {
        const aFilters = this._buildAIPromptFilters();

        this.oOData.read("/AIPromptSet", {
            filters: aFilters,
            success: resolve,
            error: reject
        });
    });
},

_clearAIPromptHtml: function () {
    const oUI = this.getView().getModel("ui");
    oUI.setProperty("/aiPromptHtml", "");
    oUI.updateBindings(true);
},

	});
});