# Value-Radar

Web-App, die den letzten Scan aus der angepinnten Nachricht im eigenen Telegram-Chat zeigt und gespielte Wetten abrechnet.

Token und Wetten liegen nur im Browser des Geräts, nicht in diesem Repository. Nach jeder Änderung `version.txt` und `V` in `index.html` gemeinsam hochzählen, dann laden sich offene Apps neu.

`ocr/` enthält Tesseract.js (Apache 2.0) und die deutschen Sprachdaten für die Texterkennung von Wettscheinen auf dem Gerät.

`scanner/` enthält die Chrome-Erweiterung, `version.json` die Version und Prüfsummen für das automatische Update.
