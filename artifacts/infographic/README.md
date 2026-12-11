# MediPass+ project infographic (D6)

One 16:9 slide that summarises the MediPass+ DEPI graduation project. Requirements and delivery
facts come from the tracked deliverables (`Documentations/MediPass_Requirements_Gathering.docx`
and `Documentations/MediPass+_Project_Planning_and_Management.docx`); the stack card reflects
the built repository.

## Files

| File | Purpose |
|---|---|
| `medipass-infographic.png` | Final slide, 2560 x 1440 px, ready for PowerPoint, Google Slides or Keynote |
| `MediPassPlus-DEPI-Infographic.pptx` | One-slide 16:9 deck (13.333 x 7.5 in) with the PNG embedded full-bleed |
| `medipass-infographic.html` | Editable slide source; open in Chrome |
| `slide.css` | Styles for the HTML source |
| `depi-logo.png` | Official DEPI logo used in the header; keep it beside the HTML |

`artifacts/` is ignored by `.gitignore`. Two folders are tracked exceptions: this infographic and
`artifacts/discussion/`, because both are part of the D6 delivery. The discussion deck is
`artifacts/discussion/MediPassPlus-DEPI-Discussion.pptx`.

## Re-rendering

The HTML is fixed at 2560 x 1440. Open `medipass-infographic.html` in a browser and capture that
viewport, for example with headless Chrome:

```powershell
chrome --headless --disable-gpu --screenshot=medipass-infographic.png --window-size=2560,1440 `
  --hide-scrollbars --force-device-scale-factor=1 medipass-infographic.html
```

Keep the HTML and CSS together: the page loads `slide.css` as a relative stylesheet.

## Editing the PPTX

The PPTX slide is a single picture, so the text is not individually editable in PowerPoint. Edit
the HTML/CSS, re-render the PNG, then replace the picture in the deck (or rebuild the deck from the
new PNG). The design is preserved exactly at any slide size because the source is 16:9.
