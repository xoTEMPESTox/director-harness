import type { ProjectState } from "@/lib/api"
import { mentionText, SHOT_MENTION } from "@/lib/mentions"
import { currentPick } from "@/lib/shots"

const shot = (id: string) => mentionText(SHOT_MENTION, id)

/** Prompts that make sense at this point of the project. */
export function suggestionsFor(state: ProjectState): { title: string; prompt: string }[] {
  const [first] = state.shots
  if (!first)
    return [
      {
        title: "Plan the shots from the brief",
        prompt: "Read the brief and propose a shot list with a length for each shot.",
      },
      {
        title: "Block out the opening",
        prompt: "Write and render a first blockout of the opening shot from the brief.",
      },
    ]
  if (!state.locked)
    return [
      {
        title: "Check it against the brief",
        prompt: "Compare the animatic with the brief and list what does not match, shot by shot.",
      },
      {
        title: `Lower the camera in ${first.id}`,
        prompt: `Lower the camera in ${shot(first.id)} and re-render it.`,
      },
      {
        title: "Find weak cuts",
        prompt: "Look through the contact sheet and tell me which cuts are hard to read.",
      },
    ]
  const next = state.shots.find((s) => !currentPick(s)) ?? first
  return [
    {
      title: `Write the handoff for ${next.id}`,
      prompt: `Build the Seedance handoff for ${shot(next.id)}.`,
    },
    {
      title: "Learn from the bad clips",
      prompt: "Go through the clips marked bad and suggest what to change in the prompts.",
    },
    {
      title: "What is left to do?",
      prompt: "List the shots that still have no good clip.",
    },
  ]
}
