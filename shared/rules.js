// How each game is played, in one place: the lobby "How to play" panels (TV and phones), the
// party hub's waiting screen, and the pop-up cards the first time a mechanic shows up mid-game.
// Game names come from party.config.yaml, so nothing here names a game. **bold** is bold.

export const RULES = {
  jeopardy: {
    overview: 'Teams take turns picking clues off the board. Answer right to win the points. Most points when the board is clear wins.',
    steps: [
      "Your team's leader (👑) picks a clue on their phone.",
      'The GM reads it out. **Your team answers first**: talk it over and say it out loud, or pass.',
      "Right: the points are yours and you pick again. Wrong: you lose half the clue's value.",
      "Wrong answer or pass: the other teams can **buzz in** on their phones. First buzz answers.",
      '**Infinity Stones** hide on the board, one per category: the room votes on who fits the prompt, and that player keeps the stone for Civil War.',
    ],
  },
  faceoff: {
    overview: 'Everyone flips cards from one shared deck. When two showing cards have the same gem, those two players race to name an example of each other\'s category.',
    steps: [
      'On your turn, tap **Flip**. Your new card shows on the TV.',
      "Same gem as someone else's card? **Face-off!** Shout an example of **their** category before they name one of yours.",
      'The GM picks the winner (lost? tap **They got me**). The winner takes the loser\'s card.',
      "The loser's next card is now showing and can start another face-off: a **cascade**.",
      'A **wild** card makes its two gems match. Most cards when the deck runs out wins.',
    ],
  },
}

// Pop-up cards, shown the first time each one happens in a game. The server says when (`intro`).
export const MECHANICS = {
  jeopardy: {
    'first-shot': {
      title: 'First shot',
      lines: [
        'The team that picked the clue answers first. Talk it over, then say your answer out loud, or pass.',
        'Right: you win the points and pick again.',
        "Wrong: you lose half the clue's value.",
        'Wrong or pass: the buzzers open for the **other** teams.',
      ],
    },
    steal: {
      title: 'Buzz in!',
      lines: [
        'The picking team missed, so the buzzers open for everyone else **as soon as this card closes**.',
        'First phone to buzz answers out loud.',
        'Right: the points are yours and your team picks next.',
        'Wrong: you lose half and your team is locked out of this clue.',
      ],
    },
    stone: {
      title: 'Infinity Stone',
      icon: 'gem',
      lines: [
        "There's no right answer: it's a **vote**.",
        'Everyone **not** on the picking team votes on their phone for the person on that team who best fits the prompt.',
        "The winner holds the stone and their team gets the points. The stone's power is theirs to use once in Civil War.",
      ],
    },
    'daily-double': {
      title: 'Daily Double',
      lines: [
        'Only the picking team plays this one, no buzzers.',
        'Their leader wagers first: from 5 up to their team score, or up to 500 if the score is lower.',
        'Right: they win the wager. Wrong: they lose it.',
      ],
    },
    'sit-out': {
      title: 'Sitting this one out',
      lines: [
        "This category is about someone in the room. Anyone whose first name matches it can't buzz on it.",
      ],
    },
  },
  faceoff: {
    faceoff: {
      title: 'Face-off!',
      lines: [
        'These two cards have the same gem.',
        'Each of you shouts an example of the **other** player\'s category (it\'s under your name).',
        'First valid answer wins. The GM decides, or the loser taps **They got me**.',
        "The winner takes the loser's top card. One card, one point.",
      ],
    },
    cascade: {
      title: 'Cascade',
      lines: [
        "The loser's next card is now showing, and it matches someone else's.",
        "That's another face-off, right away. Nobody flips until the chain is over.",
      ],
    },
    wild: {
      title: 'Wild card',
      lines: [
        'A wild sits in the middle and shows two gems. Until the next wild replaces it, those two gems **match each other**.',
        'More matches, more face-offs. Whoever flipped it flips again.',
      ],
    },
  },
}
