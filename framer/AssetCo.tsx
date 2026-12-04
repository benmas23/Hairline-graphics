// Framer code component for <hairline-assetco>.
// Paste into Assets → Code → New code file. Bump the commit hash in the import when the figure changes.
import { addPropertyControls, ControlType } from "framer"
import { useId } from "react"
import "https://cdn.jsdelivr.net/gh/benmas23/hairline-graphics@4dfb9003305241ad2ec11c43fd1ea0b2b8268059/dist/hairline.js"

type Role = "owner" | "holding" | "asset" | "party"
// [gradient top, gradient bottom, outline, inner lines] per role
type Palette = Record<Role, [string, string, string, string]>

// The soft four-colour version: green owner, lavender holdings, gold assets, coral lender and user
const MULTI: Palette = {
    owner: ["#F7FAF7", "#DCEBE1", "#7FA897", "#E3EEE7"],
    holding: ["#FBF9FD", "#E9E2F5", "#AFA2CF", "#EEE9F7"],
    asset: ["#FFFCF4", "#F8EBC8", "#CFB57E", "#F6EBCF"],
    party: ["#FEF7F3", "#F5DCCF", "#D3A38E", "#F6E2D8"],
}

/** Mixes two hex colours: t = 0 gives a, t = 1 gives b. */
function mix(a: string, b: string, t: number) {
    const p = (h: string) => {
        const s = h.replace("#", "")
        const f = s.length === 3 ? s.split("").map((c) => c + c).join("") : s.slice(0, 6)
        return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16))
    }
    const [x, y] = [p(a), p(b)]
    return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("")
}

/** One hue: every block fades from near white to a faint tint (mixed toward white, so a warm page doesn't muddy it); the outline's depth says the tier. */
function single(hue: string, bg: string): Palette {
    const w = "#FFFFFF"
    return {
        owner: [mix(w, hue, 0.04), mix(w, hue, 0.2), hue, mix(w, hue, 0.2)],
        holding: [mix(w, hue, 0.03), mix(w, hue, 0.13), mix(bg, hue, 0.6), mix(w, hue, 0.15)],
        asset: [mix(w, hue, 0.025), mix(w, hue, 0.1), mix(bg, hue, 0.47), mix(w, hue, 0.12)],
        party: [mix(w, hue, 0.025), mix(w, hue, 0.1), mix(bg, hue, 0.47), mix(w, hue, 0.12)],
    }
}

function styles(id: string, style: string, hue: string, bg: string, links: number) {
    const pal = style === "multi" ? MULTI : single(hue, bg)
    const scope = `hairline-assetco[data-nx="${id}"]`
    const defs = (Object.keys(pal) as Role[])
        .map((r) => `<linearGradient id="${id}-${r}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${pal[r][0]}"/><stop offset="1" stop-color="${pal[r][1]}"/></linearGradient>`)
        .join("")
    const link = mix(bg, style === "multi" ? "#8C7F74" : hue, links)
    // The figure's own line styles have no specificity, so a site's global CSS can beat them. These restate them for this one instance.
    const s = `${scope} svg`
    const base =
        `${scope}{--hairline-mid:${link};--hairline-lo:${mix(bg, link, 0.55)}}` +
        `${s} :is(path,polygon,ellipse,line){fill:var(--hl-plate);stroke:var(--hl-mid);stroke-width:var(--hl-sw);vector-effect:non-scaling-stroke;stroke-linejoin:round;stroke-linecap:round;opacity:1;visibility:visible}` +
        `${s} .nf{fill:none}${s} .sil{stroke:var(--hl-edge)}${s} .hi{stroke:var(--hl-hi)}${s} .lo{stroke:var(--hl-lo)}` +
        `${s} path.dash{fill:none;stroke:var(--hl-mid);stroke-dasharray:3 3}`
    const roles = (Object.keys(pal) as Role[])
        .map((r) => {
            const fill = style === "lines" ? "" : `fill:url(#${id}-${r});`
            return `${s} [data-role=${r}] path.sil{${fill}stroke:${pal[r][2]}}${s} [data-role=${r}] path.lo{stroke:${pal[r][3]}}`
        })
        .join("")
    return { defs, css: base + roles }
}

export default function AssetCo({ style = "single", hue = "#3F7A62", background = "#FAF6F3", links = 0.6, intensity = 0.5, stroke = 1 }) {
    const id = "nx" + useId().replace(/[^a-zA-Z0-9]/g, "")
    const { defs, css } = styles(id, style, hue, background, links)
    return (
        <div style={{ position: "relative", aspectRatio: "5 / 4", width: "100%" }}>
            <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: `<defs>${defs}</defs>` }} />
            <style>{css}</style>
            {/* @ts-ignore: <hairline-assetco> is a custom element */}
            <hairline-assetco
                data-nx={id}
                intensity={intensity}
                theme="light"
                label="An investment structure that rebuilds itself deal after deal"
                style={{ position: "absolute", inset: 0, "--hairline-plate": background, "--hairline-stroke": stroke }}
            />
        </div>
    )
}

addPropertyControls(AssetCo, {
    style: {
        type: ControlType.Enum,
        options: ["single", "multi", "lines"],
        optionTitles: ["Single hue", "Multi-colour", "Lines only"],
        defaultValue: "single",
    },
    hue: { type: ControlType.Color, title: "Hue", defaultValue: "#3F7A62", hidden: (p) => p.style === "multi" },
    background: { type: ControlType.Color, title: "Background", defaultValue: "#FAF6F3" },
    links: { type: ControlType.Number, title: "Link strength", min: 0.2, max: 1, step: 0.05, defaultValue: 0.6 },
    intensity: { type: ControlType.Number, title: "Hover slow", min: 0, max: 1, step: 0.05, defaultValue: 0.5 },
    stroke: { type: ControlType.Number, title: "Line width", min: 0.5, max: 2, step: 0.1, defaultValue: 1 },
})
