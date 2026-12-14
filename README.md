# Epi Info workspace

This repository contains shared build and test tooling, an inventory, and a
modernization plan for the Epi Info products. It does not contain product code.
Web Enter and Web Survey now share one repository while retaining separate
product directories, solutions, CI gates, and releases.
The [Cloud Contact Tracing fork](https://github.com/jarz/Epi-Info-Cloud-Contact-Tracing)
is retired and archived as historical reference; the other five products
remain in the modernization scope.

## Set up a new workspace

Clone this repository and the product repositories side by side in one parent
directory. Web Enter, Web Survey, and Survey API share the combined Epi-Info-Web
repository while retaining separate product directories and CI lanes.

```powershell
Set-Location C:\ei
git clone https://github.com/jarz/Epi-Info-Workspace.git
git clone https://github.com/jarz/Epi-Info-Community-Edition.git
git clone https://github.com/jarz/Epi-Info-Web.git
git clone https://github.com/jarz/Epi-Info-Cloud-Contact-Tracing.git
```

```text
C:\ei\
  Epi-Info-Workspace\      this repository; scripts in eng\, local outputs in artifacts\ and scratch\
  Epi-Info-Community-Edition\
  Epi-Info-Web\            WebEnter\, WebSurvey\, SurveyAPI\, and Database\ remain independent build lanes
  ...
```

The scripts find the products in the workspace's parent directory; pass `-Root`
to use another location. Web Enter, Web Survey, and Survey API resolve under
`Epi-Info-Web\WebEnter\`, `Epi-Info-Web\WebSurvey\`, and
`Epi-Info-Web\SurveyAPI\`; the shared SQL project resolves under
`Epi-Info-Web\Database\`. Local outputs (`artifacts\`, `scratch\`) are ignored.
The original product/database forks remain available as transition sources until CI and
deployment consumers have moved.

- [Build instructions and selected test baselines](BUILDING.md)
- [Repository and dependency inventory](INVENTORY.md)
- [Modernization plan](MODERNIZATION.md)
- [Current maintenance punchlist](PUNCHLIST.md)
- [Prioritized project updates and Cloud deployment evidence](PRIORITIES.md)

Builds do not establish deployment or service compatibility.
