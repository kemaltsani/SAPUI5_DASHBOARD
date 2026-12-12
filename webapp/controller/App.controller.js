sap.ui.define([
	"sap/ui/core/mvc/Controller",
	"sap/ui/model/json/JSONModel",
	"hr/executive/dashboard/util/ValueHelp"
], function(Controller, JSONModel, ValueHelp) {
	"use strict";

	return Controller.extend("hr.executive.dashboard.controller.App", {

		onInit: function() {

			this.oOData = this.getView().getModel("odata");
			this.oLocalModel = new JSONModel();
			this.getView().setModel(this.oLocalModel);

			// Load all dashboard data
			this._loadAllData();
			this._initChartAnimations();

this._loadDefaultMonthYear();

		},


		/* ================================================
		   LOAD ALL ODATA ENTITIES
		================================================= */
		_loadAllData: function() {

			var oCombined = {
				kpi: {},
				hc: [],
				employeeCost: [],
				benefitKind: [],
				totalCost: [],
				pillar: [],
				companyCode: []
			};

			let p1 = this._readPromise("/KPISet?$top=1").then(res => {
				let r = res.results[0];
				oCombined.kpi = {
					headCount: r.HeadCount,
					takeHomePay: r.TakeHomePay,
					employeeCost: r.EmployeeCost,
					benefitInKind: r.BenefitInKind,
					totalCost: r.TotalCost
				};
			});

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

			Promise.all([p1, p2, p3, p4, p5, p6, p7]).then(() => {

				// Store original copy for filtering
				this._originalData = structuredClone(oCombined);

				// Push into UI model
				this.oLocalModel.setData(oCombined);

				// Start UI animations
				this._startKpiCountUp();
				this._applyChartAnimation();

				setTimeout(() => {
					this._fadeInCharts();
					this._scrollToTop();
				}, 20);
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

		onOfficeFilter: function(oEvent) {
			var sOffice = oEvent.getSource().getSelectedKey();
			var oData = structuredClone(this._originalData);

			this._fadeOutCharts();

			setTimeout(() => {

				this.oLocalModel.setData(oData);

				setTimeout(() => this._fadeInCharts(), 80);

			}, 200);
		},

		/* KEEP ALL YOUR ANIMATION / THEME FUNCTIONS BELOW */
		_startKpiCountUp: function() {
			var oView = this.getView();
			var kpi = this._originalData.kpi;

			const animate = (obj, value) => {
				if (!obj) return;
				let startTime = null;
				const end = Number(value) || 0;

				const step = (ts) => {
					if (!startTime) startTime = ts;
					let progress = Math.min((ts - startTime) / 800, 1);
					let val = Math.floor(progress * end);
					obj.setText(val.toLocaleString());

					if (progress < 1) requestAnimationFrame(step);
				};
				requestAnimationFrame(step);
			};

			animate(oView.byId("kpiHC"), kpi.headCount);
			animate(oView.byId("kpiTHP"), kpi.takeHomePay);
			animate(oView.byId("kpiEmpCost"), kpi.employeeCost);
			animate(oView.byId("kpiBIK"), kpi.benefitInKind);
			animate(oView.byId("kpiTC"), kpi.totalCost);

			setTimeout(() => $(".kpiValue").css("opacity", "1"), 20);
		},

		onAfterRendering: function() {
			this._applyDarkVizProperties();
			["chartActive", "chartDept", "chartLeave", "chartGender"].forEach(id => {
				this._bindAxisHover(id);
			});

			this._initChartAnimations();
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

		_bindAxisHover: function() {
			/* unchanged */
		},

		_applyDarkVizProperties: function() {
			/* unchanged */
		},

		onToggleTheme: function() {
			const oPage = this.getView().byId("_IDGenPage1");
			const oIcon = this.getView().byId("themeToggle");

			const isDark = oPage.hasStyleClass("darkPage");

			if (isDark) {
				// Switch to LIGHT MODE
				oPage.removeStyleClass("darkPage");
				oPage.addStyleClass("lightPage");
				oIcon.setSrc("sap-icon://dark-mode"); // moon
			} else {
				// Switch to DARK MODE
				oPage.removeStyleClass("lightPage");
				oPage.addStyleClass("darkPage");
				oIcon.setSrc("sap-icon://lightbulb"); // sun
			}

			// Reapply chart theme properties (switch palette)
			this._applyDarkLightChartTheme(!isDark);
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
        onFilterSearch: async function () {

            const oMonth = this.byId("monthFilter");
            const oYear = this.byId("yearFilter");

            const filters = {
                pillars: this._getTokens("pillarFilter"),
                companyCodes: this._getTokens("companyCodeFilter"),
                months: [oMonth.data("KEY")],   // backend key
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

                const oNewData = {
                    kpi: oKPI.results[0] || {},
                    hc: oHC.results.map(r => ({ month: r.Month, value: r.Value })),
                    employeeCost: oEmpCost.results.map(r => ({ month: r.Month, amount: r.Amount })),
                    benefitKind: oBIK.results.map(r => ({ month: r.Month, amount: r.Amount })),
                    totalCost: oTotalCost.results.map(r => ({ month: r.Month, amount: r.Amount }))
                };

                this.oLocalModel.setData({
                    ...this._originalData,
                    ...oNewData
                });

                // ✔ restore displayed month name
                this._restoreMonthText();

                this._startKpiCountUp();

                setTimeout(() => this._fadeInCharts(), 50);

            } catch (err) {
                console.error("Filter error:", err);
                sap.m.MessageToast.show("Error applying filters");
            }
        },

        /* ============================================================
           RESTORE MONTH TEXT AFTER FILTERING
        ============================================================ */
        _restoreMonthText: function () {

            const oMonth = this.byId("monthFilter");
            const key = oMonth.data("KEY");

            this._readPromise("/MonthVHSet").then(res => {
                const m = res.results.find(r => r.Month === key);
                if (m) oMonth.setValue(m.MonthText);
            });
        },

        /* ============================================================
           ODATA FILTER BUILDER
        ============================================================ */
        _readOData: function (sPath, aFilters) {
            return new Promise((resolve, reject) => {
                this.oOData.read(sPath, {
                    filters: aFilters,
                    success: resolve,
                    error: reject
                });
            });
        },
        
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
					a.push(new sap.ui.model.Filter("CompanyCode", sap.ui.model.FilterOperator.EQ, c));
				});
			}

			// Months
			if (filters.months.length > 0) {
				filters.months.forEach(m => {
					a.push(new sap.ui.model.Filter("Month", sap.ui.model.FilterOperator.EQ, m));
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
				this.oLocalModel, // ✔ Correct model
				{
					title: "Select Pillar",
					entitySet: "/pillar",
					keyField: "key",
					textField: "name"
				}
			);
		},

		// 🔹 COMPANY CODE ValueHelp
		onCompanyValueHelp: function(oEvent) {
			ValueHelp.openVH(
				this.byId("companyCodeFilter"),
				this.oLocalModel, // ✔ Correct model
				{
					title: "Select Company Code",
					entitySet: "/companyCode",
					keyField: "key",
					textField: "name"
				}
			);
		},

		_getTokens: function(id) {
			return this.byId(id).getTokens().map(t => t.getKey());
		},

		_applySmoothChartUpdate: function(chartId) {
			const oChart = this.byId(chartId);
			if (!oChart) return;

			// 1) Fade out + shrink old content
			oChart.addStyleClass("chartFadeOut");

			setTimeout(() => {
				// 2) When new data is loaded → animate chart items
				oChart.setVizProperties({
					plotArea: {
						animation: {
							dataLoading: true, // smooth transition
							resizing: true
						}
					}
				});

				// 3) Fade in the updated chart
				oChart.removeStyleClass("chartFadeOut");
				oChart.addStyleClass("chartFadeIn");

			}, 120);
		},

		_initChartAnimations: function() {
			["chartActive", "chartDept", "chartLeave", "chartGender"].forEach(id => {
				const c = this.byId(id);
				if (c) {
					c.setVizProperties({
						plotArea: {
							animation: {
								dataLoading: true,
								resizing: true
							}
						}
					});
				}
			});
		},

		_barGrow: function(chartId, dataPath, valueField) {

			const oChart = this.byId(chartId);
			if (!oChart) return;

			const oModel = this.oLocalModel;
			const aData = oModel.getProperty(dataPath);
			if (!aData) return;

			// 1) Make a deep copy
			const aOriginal = JSON.parse(JSON.stringify(aData));

			// 2) Replace values with zero
			const aZero = aOriginal.map(o => {
				const x = Object.assign({}, o);
				x[valueField] = 0;
				return x;
			});

			// 3) Push zero-data → bars become empty
			oModel.setProperty(dataPath, aZero);

			// 4) Delay → then animate to real data
			setTimeout(() => {
				oModel.setProperty(dataPath, aOriginal);

				// Trigger viz animation
				oChart.setVizProperties({
					plotArea: {
						animation: {
							dataLoading: true,
							resizing: true
						}
					}
				});
			}, 120); // smooth timing
		},

      onMonthValueHelp: function () {
            ValueHelp.openSingleVH(
                this.byId("monthFilter"),
                this.oOData,
                {
                    title: "Select Month",
                    entitySet: "/MonthVHSet",
                    keyField: "Month",
                    textField: "MonthText"
                }
            );
        },

        onYearValueHelp: function () {
            ValueHelp.openSingleVH(
                this.byId("yearFilter"),
                this.oOData,
                {
                    title: "Select Year",
                    entitySet: "/YearVHSet",
                    keyField: "Year",
                    textField: "Year"
                }
            );
        },

_loadDefaultMonthYear: async function () {

    const monthPromise = this._readPromise("/MonthVHSet");
    const yearPromise  = this._readPromise("/YearVHSet");

    const [m, y] = await Promise.all([monthPromise, yearPromise]);

    const monthDef = m.results.find(r => r.IsDefault);
    const yearDef  = y.results.find(r => r.IsDefault);

    const oMonth = this.byId("monthFilter");
    const oYear  = this.byId("yearFilter");

    // ⭐ Always display month name, not number
    if (monthDef) {
        oMonth.setValue(monthDef.MonthText);   // e.g., "December"
        oMonth.data("KEY", monthDef.Month);    // backend key e.g., "12"
    }

    if (yearDef) {
        oYear.setValue(yearDef.Year);          // Displays year normally
        oYear.data("KEY", yearDef.Year);
    }
}



	});
});