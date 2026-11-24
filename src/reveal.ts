export type TrialReveal = {
  killer: boolean
  how: string
  execution: string
  confession?: string[]
}

export function chapterOneReveal(choiceId: string): TrialReveal {
  if (choiceId === "fuyumi") {
    return {
      killer: true,
      how: "She shut him in the equipment cage and ran a dryer hose from the infirmary laundry into the vent. The sign-in that put him in the infirmary was written in her hand.",
      execution: "Monokuma draws an infirmary curtain around her. A chart slides out and asks for her signature. The pen runs dry. The curtain closes, and she does not come back.",
      confession: [
        "Banri parked the dryer hose by the infirmary so the laundry vent could air. I took it off the cart and stood it behind my door. The side hook was empty because of me.",
        "Otoha popped the cage that afternoon for a ball jammed in the latch, then locked it. I was in the infirmary. The latch turned at night because she had already worked it.",
        "Kosei finished his laps, signed the pool sheet, and left wet prints on the way out. Those prints were dry before my cart ever crossed the hall.",
        "The folder Monokuma handed me was Tetsu's chart. My signature is on a clearance that let him race with a stress fracture. A sponsor paid for that signature. Dawn was going to be a reading.",
        "He still wanted the gym after dinner. He told me if the bear didn't read the chart, he would, at breakfast, in front of everyone.",
        "After lockup I wrote his name in the infirmary book for 10:40. Same pen I use on every chart. The carbon stayed blank because he was never across the desk. Rei can check the cabinet. Nothing left it.",
        "10:22, laundry cart, gym doors. The hall camera has the cart and me. 10:31, Tetsu, same hall, coming in to train. The camera has him too. The rest of the night that corridor is empty.",
        "I asked him to leave the chart unread. He said breakfast. I shut the cage from the outside and pushed the hose into the vent. The cloth tag on the fitting is from my basket.",
        "Souta called the storage hot. That was the hose, and I was already back in the hall by then.",
        "I kept the trial on the pool and on Otoha's latch because the tag, the book, and the camera are all my hour. You don't get to leave this room and look again.",
      ],
    }
  }
  return {
    killer: false,
    how: "The class named the wrong person. The notes from the investigation do not put the night on them, and the trial room does not open so anyone can look again.",
    execution: "Monokuma calls it a failed vote. The student you named is let out. Everyone who cast a vote is ended with the killing game. The handbook stops here.",
  }
}
