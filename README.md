# VirtuLayer

A Web based visual editor for drawing, editing, and managing **virtual costmap shapes** for **nav2_virtual_layer**. Load a map, draw circles, polygons, and lines directly on it, and export a ready-to-use `virtual_layer_forms.yaml`.


![alt text](docs/images/demo.gif "Demo of VirtuLayer in action"  )

## Overview

VirtuLayer is a web application It allows you to load a map, draw shapes on it, configure their properties, and export them as a YAML file.

Its exported YAML is designed to be consumed by [`nav2_virtual_layer`](https://github.com/SherifFathey), a Nav2 costmap plugin that turns these shape definitions into runtime restriction zones and cost regions on your costmap. See [Integrating with the Nav2 Costmap Plugin](#integrating-with-the-nav2-costmap-plugin) below for wiring instructions.

## Features

- 🗺️ **Map loading** — Load a standard ROS map pair (`.yaml` + `.pgm`) directly in-browser.
- ✏️ **Shape drawing** — Draw **circles**, **polygons**, and **lines** by clicking directly on the map canvas.
- 🎛️ **Shape configuration** — Set per-shape cost (1–254), optional duration (permanent or timed), line thickness, and filled/open polygon mode.
- 🕹️ **D-Pad nudging** — Fine-tune shape position with configurable step size using on-screen directional controls.
- 📋 **Shape manager table** — Searchable, sortable table of all shapes with inline edit/delete and show/hide toggles.
- ↩️ **Undo / Redo** — Full history stack (`Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z`).
- 📦 **YAML import/export** — Import an existing `virtual_layer_forms.yaml` to continue editing, or export/download a new one.
- 🌓 **Light / dark theme** toggle.
- 🖱️ **Pan & zoom** — Scroll to zoom, drag to pan.


## Usage

1. **Load a map** — Select your `map.yaml` and matching `map.pgm` files in the top-left panel, then click **Load Map**.
2. **Draw a shape** — Click **Circle**, **Polygon**, or **Line** in the Shape Manager panel, then click directly on the map:
   - **Circle** — click the center, then click the radius edge.
   - **Polygon** — click each vertex; right-click (or use **Cancel Drawing**) to close/finish.
   - **Line** — click the start point, then the end point.
3. **Configure the shape** — Set ID (or leave blank for auto-assignment), cost, duration, thickness (lines), or filled state (polygons).
4. **Fine-tune position** — Use the D-Pad nudge controls with an adjustable step size (in meters).
5. **Manage shapes** — Search, edit, hide/show, or delete shapes from the Shapes Table.
6. **Export** — Click **Download** to save your `virtual_layer_forms.yaml`.

### Keyboard & mouse shortcuts

| Action | Shortcut |
|---|---|
| Undo | `Ctrl+Z` (`Cmd+Z`) |
| Redo | `Ctrl+Y` or `Ctrl+Shift+Z` |
| Cancel active drawing | `Esc` |
| Finish polygon | Right-click |
| Pan map | drag directly |
| Zoom map | Mouse scroll |

## Shape File Format

VirtuLayer imports and exports a single-line, human-readable shape format inside `forms:`:

```yaml
forms:
  - CIRCLE(2.0 1.0 1.0) [COST:254]
  - LINESTRING(-0.77 4.8, -4.6 3.65) [THICKNESS:0.3] [COST:254]
  - POLYGON(-4.9 -1.233, -1.99 -1.63, -1.33 -6.42, -2.515 -4.5, 7.1 1.0) [COST:254]
  - POLYGON((), 6.0 -5.0, 9.0 -5.0, 3.0 -6.0, 4.0 -2.0)
```

| Type | Syntax | Notes |
|---|---|---|
| Circle | `CIRCLE(cx cy radius)` | Center + radius, in meters |
| Line | `LINESTRING(x1 y1, x2 y2, ...)` | Supports `[THICKNESS:value]` |
| Filled polygon | `POLYGON((), x1 y1, x2 y2, ...)` | Leading `()` marks it filled |
| Open polygon (polyline) | `POLYGON(x1 y1, x2 y2, ...)` | No leading `()` |

Optional tags (any shape type): `[COST:1-254]`, `[DURATION:seconds]`, `[ID:number]`. Omitted duration means the shape is permanent.

## Integrating with the Nav2 Costmap Plugin

VirtuLayer's export is a drop-in config file for the [`nav2_virtual_layer`](https://github.com/SherifFathey) Nav2 costmap plugin. To load your exported shapes at runtime:

1. **Export your shapes** from VirtuLayer (`Download` button) and save the file into your ROS 2 workspace config, e.g.:

   ```text
   your_ws/src/your_robot_bringup/config/virtual_layer_forms.yaml
   ```

2. **Register the plugin** in your costmap's `plugins` list in `nav2_params.yaml`:

   ```yaml
    global_costmap:
      global_costmap:
       ros__parameters:
         plugins: ["virtual_layer"]
         virtual_layer:
           plugin: "nav2_virtual_layer::VirtualLayer"
           enabled: true
           forms_file: "package://my_robot_nav/config/virtual_layer_forms.yaml"
   ```



3. **Launch** the plugin reads the file at startup and renders each shape as a cost region or restriction zone on the costmap.

> For full plugin installation, build instructions, and parameter reference, see the [`nav2_virtual_layer` repository](https://github.com/SherifFathey).

---

<div align="center">

**Made with ❤️ for the Robotics Community**

</div>
