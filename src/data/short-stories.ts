/**
 * Each Short's story in writing, shown on its own page (/shorts/<slug>).
 * For people who'd rather read, and for search and AI answers, which can't
 * watch a video. Taken from the videos' checked scripts: add nothing here
 * that wasn't checked for the video. `question` is how someone would ask it.
 */
export type ShortStory = { question: string; answer: string; story: string[]; takeaway: string };

export const SHORT_STORIES: Record<string, ShortStory> = {
  "loading-bar": {
    question: "Why do some loading bars feel faster than others?",
    answer:
      "Moving stripes can make a wait feel shorter. In a 2010 Carnegie Mellon study, a bar whose stripes moved backwards felt about 10% shorter than a plain one that took the same time.",
    story: [
      "Put a plain bar and a striped bar side by side and run them at the same speed. Many people will say the striped one is faster.",
      "It's a bit like sitting in a train. The next train rolls back, and it feels like you're the one moving.",
      "Nothing loads any sooner. Only the design changed.",
    ],
    takeaway: "If you can't cut the wait, design how the wait feels.",
  },
  keyboard: {
    question: "Does your phone's keyboard change the size of its keys?",
    answer:
      "Yes, but not on screen. The iPhone keyboard guesses your next letter and makes the touch area of that key bigger, so a slightly wrong tap still gives you the right letter.",
    story: [
      "Type the letter T. The area that counts as H just grew, because H often comes after T. The keys look the same, so you never notice.",
      "It's needed because a thumb covers about three keys at once.",
      "The iPhone has done this since 2007.",
    ],
    takeaway: "The area people can tap doesn't have to match what they see. Make the likely choice easier to hit.",
  },
  ball: {
    question: "Why does a ball drop in Times Square at New Year?",
    answer:
      "The idea came from ships. In 1833, a ball on a hill by the river in London dropped at one o'clock every day so sailors could set their clocks. New York borrowed it for New Year's Eve in 1907.",
    story: [
      "Before sailing, ships needed the exact time. The falling ball was a signal everyone on the river could see at once.",
      "In 1907, The New York Times was planning its New Year party. Hot ash from the last one had fallen on the crowd, so the city banned fireworks. The paper lowered a ball covered in lights instead.",
      "That first ball weighed 700 pounds. Today's weighs over 12,000.",
    ],
    takeaway: "You don't always have to invent. Borrow something that already works.",
  },
  watch: {
    question: "Why do watch ads show 10:10?",
    answer:
      "At ten past ten the hands look like a smile, and they leave the top of the dial clear, where the logo usually sits.",
    story: [
      "Older ads often used 8:20 instead. At that time the hands point down, and the watch looks like it's frowning.",
      "In 2017, researchers showed people the same watches set to three different times. Ten past ten felt the best.",
    ],
    takeaway: "Check the detail nobody mentions. It sets the mood.",
  },
  tropicana: {
    question: "Why did Tropicana's 2009 redesign fail?",
    answer:
      "The new carton dropped the orange with a straw, the picture shoppers used to find it. Sales fell 20 percent in under two months, and Tropicana brought the old carton back.",
    story: [
      "In January 2009 the orange was replaced by a glass of juice. The juice inside was the same, but to some shoppers it now looked like a store brand.",
      "The drop cost over thirty million dollars in sales. Our reading: people weren't reading the carton. They were looking for the orange.",
    ],
    takeaway: "Before you redesign anything, find the one thing people recognise, and don't touch it.",
  },
  rupee: {
    question: "Who designed the Indian rupee symbol?",
    answer:
      "Udaya Kumar, a design student from IIT Bombay. His design won a public competition, chosen from over three thousand entries, and was announced in July 2010.",
    story: [
      "Before 2010 the rupee had no symbol of its own. People wrote Rs.",
      "Kumar joined the Hindi letter र (Ra) with the Roman letter R and removed one line. The two lines at the top stand for the Indian flag, and also make an equals sign.",
      "Within a year, the symbol was on India's coins.",
    ],
    takeaway: "You don't need a big name to do big work. You need the confidence to send it in.",
  },
  spotify: {
    question: "Why did Spotify's icon turn into a disco ball?",
    answer:
      "It was for Spotify's 20th birthday, in May 2026. The disco ball was always meant to be temporary, but many people didn't know that.",
    story: [
      "The flat green circle was gone overnight. Some people thought the app was stuck updating. One said the designer should be fired.",
      "Spotify said the old icon would be back the next week. It took almost a month.",
    ],
    takeaway: "Surprise people, but let them know it's a surprise.",
  },
  honda: {
    question: "What does Honda's new logo mean?",
    answer:
      "The new H drops the old box and opens up, like two outstretched hands. Honda drew it for a new line of electric cars.",
    story: [
      "The box around the old H came from the shamisen, a Japanese string instrument.",
      "In March 2026 Honda cancelled two cars from that line, but kept the logo. It's on the Honda Alpha, built in Rajasthan, India, and launched in December 2026.",
    ],
    takeaway: "Most ideas won't make it. Trying them is how you find the one that does.",
  },
  duolingo: {
    question: "How did Duolingo make streaks work?",
    answer:
      "It made them easier to keep. One lesson a day now keeps a streak alive, instead of a full daily goal. A year later, over forty percent more people had a week-long streak.",
    story: [
      "At first you had to hit your daily goal or lose your streak, so the bigger your goal, the harder it was to keep going.",
      "There was a catch: fewer people hit their daily goals. Duolingo accepted that, because you can't teach someone who has left.",
      "In June 2026 it let people bring dead streaks back, and 15.4 million did. About fifteen million daily users had a streak of a year or more at the end of 2025.",
    ],
    takeaway: "Make it easy to show up. The rest can wait.",
  },
  google: {
    question: "What changed in Google's new logo?",
    answer:
      "In May 2026 Google made the letters slimmer and the colours brighter, and adjusted the G and the o's by hand. It was the first big change in over ten years, and most people missed it.",
    story: [
      "Google has made smaller changes before. In 2014 it moved just two letters, by one pixel. Someone on Reddit still noticed.",
      "It wanted a fresh look without losing the logo people trust.",
    ],
    takeaway: "When everyone knows your face, refine it. Don't replace it.",
  },
  letterboxd: {
    question: "Why is The New York Times buying Letterboxd?",
    answer:
      "Letterboxd is a small product people open again and again on their own, like Wordle, which the Times also bought. It is paying 330 million dollars.",
    story: [
      "Letterboxd is a diary for films: you log what you watch, rate it and review it. Two New Zealanders, Matthew Buchanan and Karl von Randow, started it in 2011, and it now has 35 million members.",
      "Three years ago it was worth about sixty million dollars. A24 and Sony wanted it too.",
    ],
    takeaway: "Build something small that people open every day.",
  },
};
