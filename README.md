# HR Executive Dashboard (SAPUI5)

An SAPUI5 / SAP Fiori freestyle app that gives HR executives a one-page view of
workforce and payroll figures, with charts built on `sap.viz` VizFrame and an AI insight panel.

<img width="1819" height="912" alt="HR Executive Dashboard preview" src="https://github.com/user-attachments/assets/4b99ec1e-8a27-4e8a-88d1-ea281126ec32" />

## Features

- **KPI cards** with trend versus the previous period:
  Head Count, Take Home Pay, Employee Cost, Benefit in Kind, Total Cost
- **Monthly column charts** for Head Count, Employee Cost, Benefit in Kind and Total Cost,
  with automatic K / M / B number scaling and formatted tooltips
- **Filters** with value help: Company Code, Year, Month, Pillar
- **AI Insight** panel that requests a generated payroll summary from the backend
- **Dark / light theme** toggle and animated KPI / chart transitions

## Backend

Data comes from the OData V2 service `ZHCM_EXE_DASHBOARD_SRV`
(`/sap/opu/odata/sap/ZHCM_EXE_DASHBOARD_SRV/`), entity sets:

| Entity set | Used for |
|---|---|
| `KPISet` | KPI cards |
| `HCSet`, `EmployeeCostSet`, `BenefitKindSet`, `TotalCostSet` | Monthly charts |
| `CompanyCodeSet`, `YearVHSet`, `MonthVHSet`, `PillarSet` | Filter value helps |
| `AIPromptSet` | AI Insight panel |

## Tech stack

| | |
|---|---|
| UI5 version | 1.71.75 (minimum), theme `sap_fiori_3` |
| Libraries | `sap.m`, `sap.ui.layout`, `sap.viz` |
| Tooling | SAP Fiori tools (`@sap/ux-ui5-tooling`), UI5 CLI 3 |
| App ID | `hr.executive.dashboard` |

## Project structure

```
webapp/
  controller/   App.controller.js (dashboard logic), View1.controller.js
  view/         App.view.xml (dashboard layout), View1.view.xml
  util/         ValueHelp.js (value help dialogs for the filters)
  css/          style.css
  i18n/         texts
  model/        models.js (device model), data.json (sample data, not loaded by the app)
  test/         unit and OPA integration test skeletons
ui5.yaml          local preview configuration
ui5-local.yaml    local preview with local UI5 resources
ui5-deploy.yaml   deployment to the ABAP repository
```

## Getting started

Prerequisite: an active Node.js LTS version with npm.

```bash
npm install
npm start          # preview in the Fiori launchpad sandbox
npm run build      # build to dist/
```

Other scripts: `npm run start-local`, `npm run start-noflp`, `npm run unit-test`, `npm run int-test`.

To preview against the SAP backend, configure a backend proxy in `ui5.yaml`
(for example `fiori-tools-proxy` with a `backend` entry for `/sap`).

> **Never put user names or passwords in `ui5*.yaml` or any other committed file.**
> Keep credentials in a local `.env` file (already in `.gitignore`) or let the tooling prompt for them.

## Deployment

The app is deployed to the ABAP repository as a BSP application with SAP Fiori tools:

```bash
npm run deploy-test   # dry run
npm run deploy        # build and deploy (target, package and transport in ui5-deploy.yaml)
```

Update the transport request in `ui5-deploy.yaml` before each deployment.

---

Generated with the SAP Fiori application generator 1.17.6 (template: Basic).
