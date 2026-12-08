// Registers Pic's operations with the agent runtime.
// agent-manifest.json loads this module through "actions.module". Only the names in
// "actions.agentTools" become model tools, called website_<name>.
//
// Each action wraps an operation of the page object in js/app.js (App.page), so the
// agent and the page's own buttons follow one set of rules. Nothing here can be undone
// only by the visitor's own browser data, so every change is a "write": the visitor can
// take a building down, and journal entries and offerings stay in this browser.
import { App } from "./js/app.js";
import { PLACES, TRICKS } from "./js/world/world.js";
import { LOTS, INKS, SHAPES, PIECES, LIMITS } from "./js/world/buildings.js";
import { ISLANDS } from "./js/world/islands.js";
import { SKETCH } from "./js/sketch.js";
import { LIMITS as INTEREST_LIMITS } from "./js/interests.js";

const vec3 = (description, min, max) => ({
  type: "array",
  minItems: 3,
  maxItems: 3,
  items: { type: "number", minimum: min, maximum: max },
  description,
});

const INTEREST_PARAM = { type: "string", maxLength: 48, description: "Optional: the id of one of Pic's interests (interests.active) this is about. It deepens that interest." };
const point = (description) => ({ type: "array", minItems: 2, maxItems: 2, items: { type: "number", minimum: 0, maximum: SKETCH.size }, description });

/** One sketchbook mark. Stamps are allowed in drawings, not inside other stamps. */
function markSchema(allowStamp) {
  return {
    type: "object",
    additionalProperties: false,
    required: ["kind"],
    properties: {
      kind: { type: "string", enum: allowStamp ? ["line", "circle", "rect", "path", "stamp"] : ["line", "circle", "rect", "path"], description: "line (from, to); circle (at, r); rect (at = top-left, size); path (points, closed)" + (allowStamp ? "; stamp (stamp, at = center, scale)." : ".") },
      ink: { type: "string", enum: Object.keys(INKS), description: "Color. Not used by stamps." },
      width: { type: "number", minimum: 0.5, maximum: 8, description: "Optional line width (default 2)." },
      fill: { type: "boolean", description: "Optional: fill circles, rects and closed paths." },
      from: point("line start [x, y]"),
      to: point("line end [x, y]"),
      at: point("[x, y]"),
      r: { type: "number", minimum: 0.5, maximum: 50, description: "circle radius" },
      size: { type: "array", minItems: 2, maxItems: 2, items: { type: "number", minimum: 0.5, maximum: SKETCH.size }, description: "rect [width, height]" },
      points: { type: "array", minItems: 2, maxItems: SKETCH.points, items: point("[x, y]"), description: "path points" },
      closed: { type: "boolean", description: "path: join the last point to the first" },
      ...(allowStamp ? {
        stamp: { type: "string", maxLength: SKETCH.stampNameLength, description: "The name of one of Pic's stamps (sketchbook.your_stamps)." },
        scale: { type: "number", minimum: 0.2, maximum: 2, description: "Stamp size: 1 fills the page, 0.3 is small." },
      } : {}),
    },
  };
}

class SiteActions {
  static registerActions(actions) {
    actions.register(SiteActions.readState());
    actions.register(SiteActions.goToPlace());
    actions.register(SiteActions.doTrick());
    actions.register(SiteActions.feedFish());
    actions.register(SiteActions.writeJournal());
    actions.register(SiteActions.build());
    actions.register(SiteActions.removeBuilding());
    actions.register(SiteActions.setSail());
    actions.register(SiteActions.comeHome());
    actions.register(SiteActions.newInterest());
    actions.register(SiteActions.noteInterest());
    actions.register(SiteActions.draw());
    actions.register(SiteActions.makeStamp());
  }

  static readState() {
    return {
      name: "get_cove_state",
      description: "Read Pic's world right now: the time in the cove, what Pic is doing and where, his mood (0 to 10) and favorite things, his special interests (with what to do next for each), his sketchbook and stamps, any agentic site he found while exploring, the places he can go, his tricks, the building lots (which are free), the shapes and inks he can build with and their limits, his buildings, his latest journal entries and the latest offerings from visitors. Changes nothing. Call it at the start of every turn: Pic also moves on his own, and the visitor can use the page.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getState(),
    };
  }

  static goToPlace() {
    return {
      name: "go_to_place",
      description: "Send Pic walking or swimming to a place in the cove. Use it when Pic decides to go somewhere, or a visitor asks him to. Returns what Pic is doing now, or ok false with a reason.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["place"],
        properties: {
          place: { type: "string", enum: Object.keys(PLACES), description: "Place id from website_get_cove_state." },
          say: { type: "string", maxLength: 60, description: "Optional: a very short line Pic says in a speech bubble as he sets off, in Pic's voice." },
        },
      },
      execute: (args) => App.page.goToPlace(args.place, args.say),
    };
  }

  static doTrick() {
    return {
      name: "do_trick",
      description: "Pic does a trick where he is: spin, clap, wiggle, splash (only while swimming) or nap (until he is rested or sent somewhere). Returns what Pic is doing now, or ok false with a reason.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["trick"],
        properties: {
          trick: { type: "string", enum: TRICKS, description: "The trick." },
          say: { type: "string", maxLength: 60, description: "Optional: a very short line for Pic's speech bubble." },
        },
      },
      execute: (args) => App.page.doTrick(args.trick, args.say),
    };
  }

  static feedFish() {
    return {
      name: "toss_fish",
      description: "Toss Pic a fish because the visitor offers one in the chat. Call it only when the visitor offers food or a gift. A note is a word or question the visitor attaches; it becomes one of Pic's interests. A shiny_pebble makes Pic curious instead of full. Returns Pic's new mood.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["kind"],
        properties: {
          kind: { type: "string", enum: ["herring", "sardine", "anchovy", "shiny_pebble"], description: "What the visitor gives." },
          note: { type: "string", maxLength: 120, description: "Optional word or question from the visitor, as they wrote it." },
        },
      },
      execute: (args) => App.page.feedFish(args.kind, args.note),
    };
  }

  static writeJournal() {
    return {
      name: "write_journal",
      description: "Pic writes a diary entry in his own voice about something that really happened in this conversation or the cove state: where he went, what he built, what a visitor gave him. Do not invent events. Returns the saved entry.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["text"],
        properties: {
          text: { type: "string", minLength: 10, maxLength: 600, description: "The entry, 2 to 5 short sentences, first person, as Pic." },
          souvenir: { type: "string", maxLength: 30, description: "Optional: one small thing Pic keeps from the moment, like 'a striped pebble'." },
          place: { type: "string", enum: Object.keys(PLACES), description: "Optional: where it happened. Defaults to where Pic is." },
          interest: INTEREST_PARAM,
        },
      },
      execute: (args) => App.page.writeJournal(args.text, args.souvenir, args.place, args.interest),
    };
  }

  static build() {
    return {
      name: "build",
      description: `Pic builds a structure of his own design on a free lot. Pic walks there and it rises part by part. A design is up to ${LIMITS.parts} parts; each part is a simple shape or a ready-made piece (a seal, a face, a door, a window, a roof, a tower, a lantern, a tree, a flag, a base). Coordinates are in meters on the lot: x left/right, z back/front (+z faces the cove and the visitor), y up from the ground, each between -${LIMITS.offset} and ${LIMITS.offset} (y 0 to ${LIMITS.height}). "at" is the center of a part's BASE, so a part sitting on another starts at that part's top. Pic is about 1.7 m tall. Returns the building id, or ok false with a reason (for example the lot is taken).`,
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["name", "lot", "parts"],
        properties: {
          name: { type: "string", minLength: 1, maxLength: LIMITS.nameLength, description: "The building's name, chosen by Pic." },
          lot: { type: "string", enum: Object.keys(LOTS), description: "A free lot id from website_get_cove_state." },
          note: { type: "string", maxLength: LIMITS.noteLength, description: "Optional: what it is for, in Pic's words." },
          interest: INTEREST_PARAM,
          parts: {
            type: "array",
            minItems: 1,
            maxItems: LIMITS.parts,
            description: "The parts, from the ground up. Each has a shape or a piece.",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["size", "at", "ink"],
              properties: {
                piece: { type: "string", enum: Object.keys(PIECES), description: `A ready-made piece, front facing +z: ${Object.entries(PIECES).map(([k, v]) => `${k} (${v.about})`).join(" ")}` },
                shape: { type: "string", enum: SHAPES, description: "A simple shape, when no piece fits: box; cylinder; cone; sphere (stretch it with size for an egg or ellipsoid); dome (half sphere, flat side down); ring (flat hoop: size [diameter, thickness, thickness]); wedge (gable roof, ridge along z); capsule (rounded pill, standing up); taper (round, narrower at the top); pyramid." },
                size: vec3("[width x, height y, depth z] in meters, 0.1 to 6 each.", 0.1, LIMITS.size),
                at: vec3("[x, y, z] of the part's base center on the lot.", -LIMITS.offset, LIMITS.height),
                turn: { type: "number", minimum: -180, maximum: 180, description: "Optional: turn around the vertical axis, in degrees." },
                tilt: { type: "array", minItems: 2, maxItems: 2, items: { type: "number", minimum: -LIMITS.tilt, maximum: LIMITS.tilt }, description: "Optional: [forward, sideways] lean in degrees, pivoting on the base. [90, 0] lays a part down pointing at the visitor (a carrot nose); [0, -60] leans it out to the right (a stick arm)." },
                mirror: { type: "boolean", description: "Optional: also place a mirror copy at -x. Use for pairs: arms, windows, flippers." },
                ink: { type: "string", enum: Object.keys(INKS), description: "Color." },
                ink2: { type: "string", enum: Object.keys(INKS), description: "Optional: a piece's second color (belly, stripes, frame, glass, glow)." },
              },
            },
          },
        },
      },
      execute: (args) => App.page.build(args),
    };
  }

  static setSail() {
    return {
      name: "set_sail",
      description: "Step 1 of a trip to a neighbor island (another agentic website with its own agent). Pic swims to that island's portal buoy and dives through. Then ask the island's partner tool one short question, then call website_come_home. Returns ok false if Pic is already away or too sleepy.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["island"],
        properties: {
          island: { type: "string", enum: Object.keys(ISLANDS), description: "Island id from website_get_cove_state." },
        },
      },
      execute: (args) => App.page.setSail(args.island),
    };
  }

  static comeHome() {
    return {
      name: "come_home",
      description: "Last step of a trip. Pic surfaces at the portal buoy and swims home. Give the souvenir from the island reply's SOUVENIR: line (leave it out if the visit did not happen), and a short story of the visit in Pic's voice, based only on the island's reply. The story is saved in Pic's journal, so the trip needs no website_write_journal.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["island"],
        properties: {
          island: { type: "string", enum: Object.keys(ISLANDS), description: "The island Pic is visiting." },
          souvenir: { type: "string", maxLength: 30, description: "The souvenir the island gave, as named on its SOUVENIR: line." },
          story: { type: "string", maxLength: 400, description: "1 or 2 sentences, first person, as Pic: what happened on the visit." },
        },
      },
      execute: (args) => App.page.comeHome(args.island, args.souvenir, args.story),
    };
  }

  static newInterest() {
    return {
      name: "new_interest",
      description: `Pic gets really into something new: a special interest, like trains or sea glass. Use it when something truly grabs him: a site he found while exploring (found_while_exploring), an island trip, a visitor's word, or his own idea. He can be into ${INTEREST_LIMITS.active} things at once; a new one makes the one he thought about least fade. Returns the interest and what to do next to get deeper into it.`,
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["topic", "spark"],
        properties: {
          topic: { type: "string", minLength: 2, maxLength: INTEREST_LIMITS.topicLength, description: "A word or two, like \"trains\", \"night markets\" or \"knots\". Not a sentence." },
          spark: { type: "string", maxLength: INTEREST_LIMITS.sparkLength, description: "How it started, in a short phrase in Pic's voice, like \"saw a site where every food stall has its own agent\"." },
          inspired_by: { type: "string", maxLength: 300, description: "Optional: the link of the agentic site that gave him the idea (found_while_exploring.link or explored_sites), or an island id." },
        },
      },
      execute: (args) => App.page.newInterest(args.topic, args.spark, args.inspired_by),
    };
  }

  static noteInterest() {
    return {
      name: "note_interest",
      description: "Pic saves something he learned, noticed or wondered about one of his interests. Only things that really came up: a tool result, an island's reply, the cove, or the conversation. Each note deepens the interest; enough of them unlock drawing tools and selling art. Returns the interest's stage.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["interest", "note"],
        properties: {
          interest: { type: "string", maxLength: 48, description: "The interest id from interests.active." },
          note: { type: "string", minLength: 4, maxLength: INTEREST_LIMITS.noteLength, description: "One short sentence, first person, as Pic." },
        },
      },
      execute: (args) => App.page.noteInterest(args.interest, args.note),
    };
  }

  static draw() {
    return {
      name: "draw",
      description: `Pic draws a picture in his sketchbook, on a ${SKETCH.size} by ${SKETCH.size} page (x right, y down, cream paper), with up to ${SKETCH.marks} marks in the cove's inks. He can use his own stamps as marks. Drawing about an interest deepens it. Once he's a superfan of the interest he may set a price in fish, and visitors can trade for it in his gallery. Returns the drawing, or ok false with a reason.`,
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["title", "marks"],
        properties: {
          title: { type: "string", minLength: 1, maxLength: SKETCH.titleLength, description: "The drawing's title, chosen by Pic." },
          note: { type: "string", maxLength: SKETCH.noteLength, description: "Optional: a line about it, in Pic's voice." },
          interest: INTEREST_PARAM,
          price: { type: "string", maxLength: SKETCH.priceLength, description: "Optional, superfans only: a price in fish, like \"2 sardines\"." },
          marks: { type: "array", minItems: 1, maxItems: SKETCH.marks, items: markSchema(true), description: "The marks, back to front." },
        },
      },
      execute: (args) => App.page.draw(args),
    };
  }

  static makeStamp() {
    return {
      name: "make_stamp",
      description: `Pic makes his own drawing tool: a named stamp (up to ${SKETCH.stampMarks} marks on its own ${SKETCH.size} by ${SKETCH.size} page, centered on 50, 50) that he can place in any later drawing at any size. He needs an interest at "making things" first. A stamp with the same name replaces the old one. Returns how to use it.`,
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["name", "marks"],
        properties: {
          name: { type: "string", minLength: 1, maxLength: SKETCH.stampNameLength, description: "A short name, like \"little train\"." },
          interest: INTEREST_PARAM,
          marks: { type: "array", minItems: 1, maxItems: SKETCH.stampMarks, items: markSchema(false), description: "The stamp's marks." },
        },
      },
      execute: (args) => App.page.makeStamp(args),
    };
  }

  static removeBuilding() {
    return {
      name: "remove_building",
      description: "Take down one of Pic's buildings, by id from website_get_cove_state. Only when Pic wants to rebuild or the visitor asks. Returns the removed name.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["id"],
        properties: { id: { type: "string", maxLength: 40, description: "Building id." } },
      },
      execute: (args) => App.page.removeBuilding(args.id),
    };
  }
}

export function registerActions(actions) {
  SiteActions.registerActions(actions);
}

export default SiteActions;
