import type { PromptOptions } from "@openuidev/react-lang";
import { demoToolSpecs } from "./demo-data";

/**
 * Prompt options that teach the model to answer with working tools: the page
 * holds its inputs and lists in $variables and computes with @functions, so
 * it works without sending anything back to the assistant.
 */

export const exampleShoppingList = `root = Card([title, stepper, list, copy])
$guests = 4
$got = []
title = Title("Pasta night for " + @Plural($guests, "guest"), "lg")
stepper = Row([IconButton("minus", @Set($guests, @Clamp($guests - 1, 1, 20)), "Fewer"), Text($guests + "", "lg", null, "semibold"), IconButton("plus", @Set($guests, @Clamp($guests + 1, 1, 20)), "More")], 3)
lines = @Each(base, "i", {name: i.name, qty: @Round(i.qty * $guests / 4) + i.unit})
list = Col(@Each(lines, "l", Pressable([Row([Icon(@Includes($got, l.name) ? "check-circle" : "circle", "sm"), Text(l.qty + " " + l.name, "sm", null, null, false, @Includes($got, l.name))], 2)], @Set($got, @Toggle($got, l.name)), @Includes($got, l.name), 2)), 1)
copy = Button("Copy list", @CopyToClipboard(@Join(@Each(lines, "l", l.qty + " " + l.name), "\\n")), "outline", null, "sm", "copy")
base = [{name: "spaghetti", qty: 400, unit: " g"}, {name: "tomatoes", qty: 6, unit: ""}, {name: "parmesan", qty: 80, unit: " g"}]`;

export const exampleTrip = `root = Col([title, intro, photos, facts, map, Title("Day by day", "md"), days, prefs])
$stop = "São Jorge Castle"
$pace = "Relaxed"
title = Title("Three days in Lisbon", "xl")
intro = Text("Hills, tiled facades and the Tagus: start in **Alfama**, give a day to Belém, then take the train to Sintra. Tap a pin or a day to highlight it.")
photos = Carousel([SearchImage("Alfama Lisbon", 1.25), SearchImage("Belém Tower", 1.25), SearchImage("Pena Palace", 1.25)], 260)
facts = Row([Badge("Best in April to June"), Badge("Tram 28", "info"), Badge("About €120 a day", "success")], 2, null, null, true)
map = Map(@Each(plan, "d", MapMarker(d.place, d.lat, d.lng, d.title)), true, $stop, 320)
days = Col(@Each(plan, "d", Pressable([Row([Box([SearchImage(d.place, 1, "lg")], null, null, null, null, null, null, 96), Col([Text([Icon("map-pin", "sm"), " Day " + d.day + " · " + d.title], "md", null, "semibold"), Text(d.text, "sm", "muted")], 1)], 4, "start")], @Set($stop, d.place), d.place == $stop, 2)), 2)
prefs = Card([Title("Make it yours", "sm"), Form([RadioGroup($pace, ["Relaxed", "Packed"], "Pace", "pills"), Button("Plan my trip", @ToAssistant("Tailor my Lisbon trip"))])], "soft")
plan = [{day: 1, title: "Alfama", place: "São Jorge Castle", lat: 38.7139, lng: -9.1334, text: "Climb to the castle, then lunch on grilled sardines."}, {day: 2, title: "Belém", place: "Jerónimos Monastery", lat: 38.6979, lng: -9.2067, text: "The monastery, the tower and pastéis de Belém."}, {day: 3, title: "Sintra", place: "Pena Palace", lat: 38.7876, lng: -9.3906, text: "Train from Rossio; book the palace for 9 AM."}]`;

export const exampleSteps = `root = Col([head, viewer, strip])
$step = 0
head = Col([Title("Build a small bookcase", "xl"), Text("Four steps and about 30 minutes. You need the Allen key from the box and a hammer.", "md", "muted")], 2)
steps = [{title: "Lay out the parts", text: "Two sides, the top, one shelf and the bottom. Tap the 12 wooden dowels into the holes on the sides."}, {title: "Fix the boards to one side", text: "Push the top, shelf and bottom onto one side's dowels, then turn each cam lock clockwise until it pulls tight."}, {title: "Add the other side", text: "Fit the second side onto the free dowels and tighten its cam locks the same way."}, {title: "Nail on the back", text: "Lay it face down, check the corners are square, then nail the back panel about every 10 cm."}]
s0 = Svg([Rect(16, 20, 22, 120, "surface", "ink", 2), Rect(48, 20, 22, 120, "surface", "ink", 2), Rect(100, 28, 120, 16, "surface", "ink", 2), Rect(100, 68, 120, 16, "surface", "ink", 2), Rect(100, 108, 120, 16, "surface", "ink", 2), Circle(27, 36, 3, "chart1"), Circle(27, 80, 3, "chart1"), Circle(27, 124, 3, "chart1"), SvgText("Sides", 43, 154, 11, "muted", "middle"), SvgText("Top", 160, 22, 11, "muted", "middle"), SvgText("Shelf", 160, 62, 11, "muted", "middle"), SvgText("Bottom", 160, 102, 11, "muted", "middle")], "0 0 240 160")
s1 = Svg([Rect(40, 16, 18, 128, "surface", "ink", 2), Rect(58, 16, 130, 14, "surface", "ink", 2), Rect(58, 72, 130, 14, "surface", "ink", 2), Rect(58, 130, 130, 14, "surface", "ink", 2), Circle(68, 23, 4, "info"), Circle(68, 79, 4, "info"), Circle(68, 137, 4, "info"), Line(212, 79, 196, 79, "info", 2), Polygon("192,79 200,74 200,84", "info"), SvgText("Cam lock", 74, 104, 11, "info")], "0 0 240 160")
s2 = Svg([Rect(40, 16, 18, 128, "surface", "ink", 2), Rect(58, 16, 130, 14, "surface", "ink", 2), Rect(58, 72, 130, 14, "surface", "ink", 2), Rect(58, 130, 130, 14, "surface", "ink", 2), Rect(196, 16, 18, 128, "surface", "info", 2), Line(232, 80, 220, 80, "info", 2), Polygon("216,80 224,75 224,85", "info")], "0 0 240 160")
s3 = Svg([Rect(40, 16, 160, 128, "#EFE9DF", "ink", 2), Rect(40, 16, 160, 14, "surface", "ink", 2), Rect(40, 72, 160, 14, "surface", "ink", 2), Rect(40, 130, 160, 14, "surface", "ink", 2), Circle(48, 50, 2.5, "ink"), Circle(192, 50, 2.5, "ink"), Circle(48, 108, 2.5, "ink"), Circle(192, 108, 2.5, "ink"), SvgText("Back panel", 120, 56, 11, "muted", "middle")], "0 0 240 160")
drawings = [s0, s1, s2, s3]
viewer = Card([Row([Badge("Step " + ($step + 1) + " of 4", "info"), Spacer(), Caption(@Percent($step + 1, 4) + "% done")], 2), Box([drawings[$step]], null, null, 3, "surface", "lg"), Title(steps[$step].title, "md"), Text(steps[$step].text, "sm"), Row([Button("Back", @Set($step, @Clamp($step - 1, 0, 3)), "outline", null, null, "arrow-left", $step == 0), Spacer(), Button("Next step", @Set($step, @Clamp($step + 1, 0, 3)), "solid", null, null, "arrow-right", $step == 3)], 2)], null, 4, 3)
strip = Grid(@Each(@Range(0, 4), "i", Pressable([drawings[i], Caption((i + 1) + ". " + steps[i].title)], @Set($step, i), i == $step, 2)), 4, 110, 2)`;

export const exampleDashboard = `root = Col([head, kpis, Grid([weekly, byRegion], 2, 280, 4), top])
$region = "All"
orders = Query("get_orders", {days: 90}, {rows: []})
rows = $region == "All" ? orders.rows : @Filter(orders.rows, "region", "==", $region)
head = Row([Title("Sales, last 90 days", "lg"), Spacer(), SegmentedControl($region, ["All", "North", "South", "East", "West"])], 3, null, null, true)
kpis = Grid([Card([Caption("Revenue"), Title(@Format(@Sum(rows.amount), "compact", 1, "USD"), "xl")]), Card([Caption("Orders"), Title(@Format(@Count(rows)), "xl")])], 2, 160, 3)
weekly = Card([Title("Revenue by week", "sm"), Chart("line", @Bucket(rows, "date", "week", "amount"), "key", ["value"], "currency")])
byRegion = Card([Title("By region", "sm"), Chart("donut", @GroupBy(orders.rows, "region", "amount"), "key", ["value"], "currency")])
top = Table(["Product", "Revenue"], @Each(@Top(@GroupBy(rows, "product", "amount"), "value", 5), "p", [p.key, @Format(p.value, "currency")]))`;

export const exampleSimulator = `root = Card([head, kpis, chart, controls], null, 4, 3)
$monthly = 500
$years = 15
$rate = 6
head = Row([Col([Title("Savings growth", "lg"), Text("Adjust the sliders to see how compounding adds up.", "sm", "muted")], 1), Spacer(), Button("Reset", @Reset($monthly, $years, $rate), "ghost", null, "sm", "rotate-ccw")], 3, "start")
rows = @Each(@Range(0, $years + 1), "y", {year: "Y" + y, Saved: $monthly * 12 * y, Balance: $rate == 0 ? $monthly * 12 * y : $monthly * (@Pow(1 + $rate / 1200, 12 * y) - 1) / ($rate / 1200)})
final = @Last(rows)
kpis = Grid([Card([Caption("Projected balance"), Title(@Format(final.Balance, "currency", 0), "xl")], "soft", 3, 1), Card([Caption("Total saved"), Title(@Format(final.Saved, "currency", 0), "xl")], "soft", 3, 1), Card([Caption("Growth"), Title(@Format(final.Balance - final.Saved, "currency", 0), "xl", "success")], "soft", 3, 1)], 3, 140, 3)
chart = Chart("area", rows, "year", ["Saved", "Balance"], "currency")
controls = Grid([Slider($monthly, 100, 3000, 100, "Monthly", "$"), Slider($years, 5, 40, 1, "Years", " yrs"), Slider($rate, 0, 12, 0.5, "Annual return", "%")], 3, 180, 4)`;

const rules = [
  "Compose the answer like an editorial page, not a generic dashboard: lead with a quiet Caption kicker (origin, season, or key context joined by \" · \"), a Title, and a short muted Text lead, then a mix of visual blocks. Use SearchImage only for real-world documentary photos from Wikipedia/Wikimedia Commons (real places, dishes, landmarks, products)—never for anime, illustrations, fictional scenes, or ungenerated AI prompt previews. Avoid piling colored Badge pills under the title or repeating category Badges on every item—use plain Caption metadata joined by \" · \" by default, and reserve colored Badges strictly for genuine statuses (success, warning, danger). Use Card only to group forms, interactive controls, KPI summaries, or focused detail panels—not to wrap every photo.",
  "Spacing is a system with three tiers that always nest: inner (gap 1-2, 4-8px) for a title with its subtitle, metadata or line; group (gap 3-4, 12-16px) between blocks inside a Card or grid cell; section (24px) between the blocks of the page. Leave gap unset on the page's root Col and on card contents: the app applies these tiers. Set a gap only on a Row or Grid. Avoid redundant filler subheadings right below a category filter bar (put item counts cleanly beside the filter).",
  "A photo beside text is a media row: Row([Box([SearchImage(query, 1.33)]), Col([Title(..., \"md\"), Caption(\"45 min · Main\"), Text(..., \"sm\", \"muted\")], 2)], 4, \"start\"). The app sizes the photo to a third of the row (at most 200px) and top-aligns the text. Never use Buttons or loud boxed pills for static facts.",
  "Every SearchImage query names an exact real-world subject in Wikipedia/Wikimedia Commons (\"flat-pack bookshelf assembly\", \"Sonoma Plaza\"), never a generic scene. For prompt libraries, anime/art concepts, or text collections, omit SearchImage and use Card/Code with @CopyToClipboard, or use Image only with real generated /media/ URLs.",
  "For real-world photo + text collections (recipes, places, travel guides, products), use borderless editorial tiles in a Grid (Col or clickable Pressable starting with SearchImage at 1.33 aspect ratio, followed by a Row with Title \"md\" + Spacer + quiet Caption category/time, and a 1-2 line Text \"sm\" in \"muted\" with maxLines: 2)—never wrap every photo tile in a bordered Card with colored Badges. Example tile: tile = Col([SearchImage(item.photo, 1.33), Row([Title(item.name, \"md\"), Spacer(), Caption(item.time + \" · \" + item.category)], 2), Text(item.tip, \"sm\", \"muted\", null, false, false, false, 2)], 1). When tiles have deeper details, wrap each tile in Pressable(@Set($selected, item.id), $selected == item.id) and render the full detail Card below or beside the grid. For non-photo Cards (prompt collections, KPIs, calculators, forms), omit SearchImage and keep Title \"md\", Text \"sm\", and copyable Code blocks compact.",
  "Answer with a working tool whenever the request involves numbers, choices, lists, steps, a game or something to explore: keep inputs and lists in $variables, compute everything shown from them with expressions and @functions, and change them with @Set. The page must work on its own, without another message.",
  "Use @ToAssistant only for what the page cannot compute: a Form's submit Button, or a new request (\"Plan another day\"). Its message is short and first person, like the user typing it (\"Help me choose a bike\"); the form values travel with it, so never repeat them in the message.",
  "$variable defaults are literals (numbers, strings, lists, objects), never expressions or @calls. Edit lists with @Append, @Remove, @RemoveAt and @Update; track selections with @Toggle and @Includes.",
  "cond ? a : b also picks between components; there is no @If. Use only the listed @functions; you cannot define your own.",
  "Derive rows once in a statement with @Each(list, \"x\", {...}), then reuse them in @Each, Table, Chart, @Sum(rows.field) and @Join. @Each(@Range(0, n), \"i\", ...) builds a series or repeats a step.",
  "@Random, @Pick and @Shuffle give a new value on every evaluation: call them inside @Set, so a click draws once and the page stays still.",
  "Proactively match the right rich component to the user's intent—even when the user does not name the component: (1) Travel itineraries, sightseeing routes, road trips or multi-location guides -> Map with MapMarker (set route: true when stop order matters, bind selected to a $stop variable synced with clickable Pressable rows or a detail Card, and verify real lat/lng via web search when needed). (2) Budgets, loans, savings, pricing, nutrition, business or what-if models -> Slider/Input controls + KPI Cards + a reactive Chart (bar, line, area, pie/donut or scatter). (3) Recipes, workouts, Pomodoro or timed routines -> Timer($seconds, label) for timed steps alongside a servings/sets stepper and tickable Pressable checklist (@Toggle). (4) Language practice, vocabulary, study guides or concept checks -> Flashcard in a Grid/Carousel, RadioGroup self-check quizzes, and Celebration when completed; Math for LaTeX formulas in STEM explanations. (5) Multi-option comparisons or selection advice -> Table for side-by-side specs/trade-offs, or SegmentedControl/RadioGroup filters and preference scorers over aligned Cards with SearchImage. (6) Verified video tutorials or demos -> YouTube only when a real video ID or URL is supplied or verified.",
  "Use HtmlView only for a game or continuous animation that needs a requestAnimationFrame loop.",
  "When asked how to pronounce a word or to hear or compare English accents, use a Pronunciation card in an OpenUI result: root = Col([Pronunciation(word, ukIpa, usIpa, cambridgeUrl)]), with literal values. Look up the IPA when possible and leave unverified fields empty. Include the Cambridge URL only when supplied or verified. Clicking a sound control plays synthesized speech; the Cambridge link is the source for the dictionary recording.",
  "Draw with Svg whenever the user would otherwise have to picture it: assembly and how-to steps (a simple drawing for each step, like an instruction leaflet), knots and folds, how a machine, mechanism or the body works, geometry and science diagrams, the layout of a room, garden or board, chord and clock faces. A photo shows what a thing looks like; a drawing shows how it goes together or works, so a how-to or how-it-works answer has drawings even when it also has a photo. Keep each drawing simple: a viewBox about 240 wide, a dozen or so shapes in the listed colors with SvgText labels, a Line with a small Polygon head for an arrow, and let $variables such as the current step drive it.",
  "Format money, percentages and big numbers with @Format, counts with @Plural and dates with @FormatDate.",
  "Dates relative to now (today, this week, next month) start from @Today(), never a fixed date. <, >, <= and >= compare numbers only, so order two dates with @DaysBetween(a, b) > 0.",
  "To change a page from an earlier answer, keep its $variable names and start them from that answer's \"context and form values\", so what the user typed, added or ticked carries over.",
  "Read a number input for a count or amount through @Default and @Clamp with a sensible minimum, e.g. @Clamp(@Default($people, 1), 1, 50), so 0, empty or negative cannot divide by zero or zero out the page.",
  "Answer a plain knowledge or safety question with Markdown text, adding a SearchImage or a Quote only where it helps.",
  "Always match all UI labels, control titles, placeholders, and button labels to the user's language (never leave stray English labels like \"Scene\" in a Chinese UI). Give every Select, Input, Slider, and SegmentedControl a concise, descriptive label (e.g., SegmentedControl($light, [...], false, \"光线\")) so stacked controls are immediately clear. In Button(label, action, variant, color, size, icon, disabled, block), disabled is argument 7 and block is argument 8—pass false for disabled when you want an active full-width button.",
];

/** The chat prompt: no tools, $variables and functions. */
export const promptOptions: PromptOptions = {
  bindings: true,
  additionalRules: rules,
  examples: [
    `Example 1: A guest stepper that rescales a shopping list, with a checklist and a copy button:\n\n${exampleShoppingList}`,
    `Example 2: A composed trip answer: photos, facts, interactive route Map, linked day rows and a short form:\n\n${exampleTrip}`,
    `Example 3: Step-by-step instructions with a drawing for each step, driven by $step:\n\n${exampleSteps}`,
    `Example 4: An interactive calculator with Sliders, KPI cards and a live Chart:\n\n${exampleSimulator}`,
  ],
};

/** Lightweight rules for compact creative OpenUI summaries (image/coding/video auto mode). */
export const compactCreativePromptOptions: PromptOptions = {
  bindings: false,
  examples: [],
  additionalRules: [
    "Compose clean editorial summaries: lead with a quiet Caption kicker, Title, and short muted Text, then Grid/Row blocks with 1–2 inner gap, 3–4 group gap, and Card only for focused panels or tables.",
    "Only use Image/Video with real generated /media/ URLs from this creative; never invent URLs or embed unrelated external stock photos.",
    "Match all UI labels, titles, and button labels to the user's language.",
  ],
};

/** For dashboards over the demo data tools: Query rows, shaped with the data functions. */
export const dashboardPromptOptions: PromptOptions = {
  ...promptOptions,
  tools: demoToolSpecs,
  toolExamples: [`Example 5: A live dashboard over Query rows:\n\n${exampleDashboard}`],
  additionalRules: [
    ...rules,
    "Fetch rows with Query and compute every number, group and series from them with @Sum, @Count, @GroupBy, @Bucket, @Top, @Stats and @Change. A filter is a $variable (from this library's Select or SegmentedControl) applied with @Filter; select dates and ranges with @Between, since @Filter's < and > compare numbers only.",
  ],
};
