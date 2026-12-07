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
import { LOTS, INKS, SHAPES, LIMITS } from "./js/world/buildings.js";
import { ISLANDS } from "./js/world/islands.js";

const vec3 = (description, min, max) => ({
  type: "array",
  minItems: 3,
  maxItems: 3,
  items: { type: "number", minimum: min, maximum: max },
  description,
});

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
  }

  static readState() {
    return {
      name: "get_cove_state",
      description: "Read Pic's world right now: the time in the cove, what Pic is doing and where, his mood (0 to 10) and favorite things, the places he can go, his tricks, the building lots (which are free), the shapes and inks he can build with and their limits, his buildings, his latest journal entries and the latest offerings from visitors. Changes nothing. Call it at the start of every turn: Pic also moves on his own, and the visitor can use the page.",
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
        },
      },
      execute: (args) => App.page.writeJournal(args.text, args.souvenir, args.place),
    };
  }

  static build() {
    return {
      name: "build",
      description: `Pic builds a structure of his own design on a free lot. Pic walks there and it rises part by part. A design is up to ${LIMITS.parts} simple parts. Coordinates are in meters on the lot: x left/right, z back/front (+z faces the cove), y up from the ground, each between -${LIMITS.offset} and ${LIMITS.offset} (y 0 to ${LIMITS.height}). "at" is the center of a part's BASE, so a part sitting on another starts at that part's top. Pic is about 1.7 m tall. Returns the building id, or ok false with a reason (for example the lot is taken).`,
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["name", "lot", "parts"],
        properties: {
          name: { type: "string", minLength: 1, maxLength: LIMITS.nameLength, description: "The building's name, chosen by Pic." },
          lot: { type: "string", enum: Object.keys(LOTS), description: "A free lot id from website_get_cove_state." },
          note: { type: "string", maxLength: LIMITS.noteLength, description: "Optional: what it is for, in Pic's words." },
          parts: {
            type: "array",
            minItems: 1,
            maxItems: LIMITS.parts,
            description: "The shapes, from the ground up.",
            items: {
              type: "object",
              additionalProperties: false,
              required: ["shape", "size", "at", "ink"],
              properties: {
                shape: { type: "string", enum: SHAPES, description: "box; cylinder; cone; sphere; dome (half sphere, flat side down); ring (flat hoop: size [diameter, thickness, thickness]); wedge (gable roof, ridge along z)." },
                size: vec3("[width x, height y, depth z] in meters, 0.1 to 6 each.", 0.1, LIMITS.size),
                at: vec3("[x, y, z] of the part's base center on the lot.", -LIMITS.offset, LIMITS.height),
                turn: { type: "number", minimum: -180, maximum: 180, description: "Optional: turn around the vertical axis, in degrees." },
                ink: { type: "string", enum: Object.keys(INKS), description: "Color." },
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
