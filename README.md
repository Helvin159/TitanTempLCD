# TITAN Temp LCD

Minimal iCUE LCD temperature widget proof of concept for Corsair pump LCD devices.

## Package Contents

- `manifest.json`: Windows-only widget manifest targeting `pump_lcd`.
- `index.html`: iCUE sensor setting metadata and LCD DOM shell.
- `styles/widget.css`: fixed no-scroll LCD layout for square and circular previews.
- `scripts/widget.js`: sensor lifecycle, browser fallback, conservative formatting, and temperature bar.
- `common/plugins/*.js`: browser-safe shims for the iCUE wrapper paths.

## Windows Validation

On the Windows machine with iCUE installed, replace the two files under `common/plugins/` with the official files from the iCUE install when available:

- `IcueWidgetApiWrapper.js`
- `SimpleSensorApiWrapper.js`

Then run:

```powershell
icuewidget validate TitanTempLCD
icuewidget package TitanTempLCD
```

Import the generated `.icuewidget` in iCUE from the LCD widgets panel, assign it to the TITAN 360 LCD, and choose a temperature sensor from the widget settings.
