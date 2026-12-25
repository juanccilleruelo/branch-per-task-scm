# Repository Open Graph image

The image chosen for **Branch per Task SCM**, in the Paper & Ink style: a branch tree with one ticket per task, its associated tests, and the release at the end of the trunk.

![Branch per Task SCM](repository-open-graph.png)

## Characteristics

- File: `repository-open-graph.png`.
- Format: RGB PNG, 1280 × 640 px.
- Message: "One branch per task", with the flow task → branch → tests → release and Forge Master approval.
- Palette: warm paper, burgundy, and ink.
- Safe area: critical content stays within x 80–1200, y 80–560, following the `repository-open-graph-template.png` template, which is kept unchanged as a reference.
- Fonts: Segoe UI, Georgia, and JetBrains Mono.

## Usage

On GitHub: **Settings → General → Social preview → Edit → Upload an image…** and upload `repository-open-graph.png`.

It can also be referenced from the main README:

```markdown
![Branch per Task SCM](images/repository-open-graph.png)
```

## Regenerating

The source is at [`src/repository-open-graph.html`](src/repository-open-graph.html). With Microsoft Edge installed, from the repository root:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File images\src\render.ps1
```

If Edge is installed at a different path:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File images\src\render.ps1 -EdgePath "C:\path\to\msedge.exe"
```

The script regenerates only `repository-open-graph.png` and does not modify the template.
