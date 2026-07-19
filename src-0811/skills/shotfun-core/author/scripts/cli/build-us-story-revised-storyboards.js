#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const ROOT = '/Users/jason/Documents/shotfun-agent';
const FINAL_DIR = path.join(ROOT, 'shotfun-output/projects/us-story-season1/final');
const WORKBENCH_DIR = path.join(FINAL_DIR, 'review-workbench');
const DATA_PATH = path.join(WORKBENCH_DIR, 'data.json');
const OUT_PATH = path.join(WORKBENCH_DIR, 'revised-storyboards-en.json');

const style = [
  '15-second cinematic historical drama with synchronized natural audio',
  'realistic period detail',
  'low saturation',
  'restrained acting',
  'no subtitles',
  'no on-screen text',
  'no modern objects',
].join(', ');

const characterLine = 'Keep the Blackwood family continuity visible when relevant, keep period costumes consistent with the reference images, and avoid exaggerated acting.';
const runningLines = 'Keep the three running lines present when relevant: family survival, community or governance choices, and land, labor, trade, or imperial pressure.';

const plans = {
  4: {
    title: 'Who Owns the Continent',
    scenes: [
      {
        heading: 'Exterior, tribal camp, night',
        beats: [
          'Firelight on an Indigenous elder telling children about rivers, ancestors, and paths older than the ships on the horizon.',
          'Taho listens as pale sails appear beyond the dark water; the camp grows still, sensing that trade will not be simple.',
          'Elder says in English: "They come from the sea and say they want to buy land. Can a river sell itself?"',
          'Narration in English: "When two worlds meet, the hardest word to translate is not language. It is ownership."',
        ],
      },
      {
        heading: 'Exterior, trading place, day',
        beats: [
          'English traders lay out iron pots, cloth, knives, and muskets while young warriors study the goods with excitement.',
          'The elder watches the exchange with concern as William and Edward carry timber nearby, caught between curiosity and unease.',
          'Merchant says in English: "One fur for one knife. Fair trade." Taho answers: "Fair today. What about tomorrow?"',
          'William notices an Indigenous child burning with fever, hinting that trade carries invisible consequences.',
        ],
      },
      {
        heading: 'Exterior, riverbank, dusk',
        beats: [
          'William and Taho sit apart from the trading noise, the river moving between them like a quiet border.',
          'William says in English: "We only want to survive." Taho answers: "So do we." Neither boy knows what survival will cost.',
          'Narration in English: "Trade, disease, firearms, and paper deeds entered North America together. Alone, none explained the disaster. Together, they changed the continent."',
          'Taho presses his hand into the soil and says in English: "Remember this. This place is not empty."',
        ],
      },
    ],
  },
  5: {
    title: 'Virginia Wager',
    scenes: [
      {
        heading: 'Interior, Blackwood home, night',
        beats: [
          'An older William reads a letter from John in Virginia while young Jonathan leans close to the candlelit table.',
          'The letter pulls the room into Jamestown: men expecting gold instead find marsh, insects, hunger, and damp timber.',
          'John voiceover in English: "We came for gold. We found swamp, mosquitoes, and hunger."',
          'Narration in English: "Not every colony began as a refuge. Some began as a business."',
        ],
      },
      {
        heading: 'Exterior, Jamestown marsh, day',
        beats: [
          'John and exhausted colonists dig in mud while a company representative demands visible profit for London.',
          'The Powhatan envoy arrives with food but studies the expanding palisade with alarm.',
          'Company representative says in English: "London wants results, not excuses." John answers: "We do not know what we will eat tomorrow."',
          'Powhatan envoy points to the wall and says in English: "Beyond that line, you are no longer guests."',
        ],
      },
      {
        heading: 'Exterior, tobacco field, dusk',
        beats: [
          'John rolls a tobacco leaf between his fingers as the colonists see a possible rescue in the crop.',
          'William folds the letter at home while Jonathan tries to understand whether profit can save people without changing them.',
          'John voiceover in English: "This leaf may save us." Jonathan asks: "Did it save them?" William answers: "Perhaps. Some things save a man and swallow him too."',
          'The frame fills with tobacco leaves, turning hope into the first shadow of plantation labor.',
        ],
      },
    ],
  },
  6: {
    title: 'The Color of the Wind',
    scenes: [
      {
        heading: 'Exterior, Virginia dock, day',
        beats: [
          'Cargo is unloaded at the dock: tools, tobacco barrels, indentured servants, and a frightened African boy named Cofi.',
          'Mary is called by contract while Cofi is pushed forward as property; Jonathan sees the difference before anyone explains it.',
          'Narration in English: "Freedom in the new world was uneven from the beginning. Some signed contracts. Some had even their names taken away."',
          'Cofi looks from the water to the fields, understanding that arrival is not the same as hope.',
        ],
      },
      {
        heading: 'Exterior, plantation, day',
        beats: [
          'Mary and Cofi work in tobacco under harsh sun; Mary points to the paper that says her labor has an end date.',
          'The plantation owner tells William that tobacco needs hands, more hands, and cheaper hands.',
          'Mary says in English: "Seven years. After seven years, I can leave." William says: "People are not tools." The owner answers: "In a ledger, people are cost."',
          'Jonathan watches adults turn morality into accounting while Cofi remains silent beside the plants.',
        ],
      },
      {
        heading: 'Exterior, plantation, dusk',
        beats: [
          'Jonathan secretly brings water to Cofi near the edge of the field as evening hides the gesture.',
          'Cofi accepts the water but questions the word Jonathan has heard all his life.',
          'Cofi says in English: "You speak often of freedom." Jonathan answers: "My father says it is why we came." Cofi asks: "Then why do I not hear it call my name?"',
          'Narration in English: "The first crack in the American story was already inside that question."',
        ],
      },
    ],
  },
  7: {
    title: 'In the Name of God',
    scenes: [
      {
        heading: 'Interior, meetinghouse, day',
        beats: [
          'The pastor preaches purity before a tight Puritan congregation; Anne rises in the corner and the room tightens.',
          'Jonathan looks to William as Anne challenges the idea that conscience must pass through ministers.',
          'Anne says in English: "If every soul must pass through you to hear God, where is conscience?" The pastor answers: "Pride will lead this town into darkness."',
          'Narration in English: "People who came for religious freedom soon faced a harder question: did freedom include beliefs they feared?"',
        ],
      },
      {
        heading: 'Interior, trial room, day',
        beats: [
          'Town residents crowd the trial room while William steps forward, trying to slow the judgment.',
          'The pastor frames expulsion as protection; Anne frames it as the old oppression wearing new clothes.',
          'William says in English: "Did we not leave England because we could not bear compulsion?" Pastor answers: "We left to build the right community." Anne says: "How is that different from them?"',
          'The room chooses order over argument, and William realizes that fear can sound like faith.',
        ],
      },
      {
        heading: 'Exterior, town gate, dusk',
        beats: [
          'Anne is driven out through the town gate as Jonathan watches wagon tracks cut the snow.',
          'Jonathan asks whether Anne was wrong; William cannot give the clean answer a child wants.',
          'Jonathan says in English: "Was she wrong?" William answers: "I do not know. I only know that driving someone away is easier than answering her."',
          'Snow begins to cover the wheel ruts, but the choice remains visible to William.',
        ],
      },
    ],
  },
  8: {
    title: 'Voice of Freedom',
    scenes: [
      {
        heading: 'Exterior, wilderness road, morning',
        beats: [
          'The expelled travelers struggle along a cold road while William approaches quietly with a sack of grain.',
          'Anne sees the danger in his kindness and asks whether he fears being seen.',
          'Anne says in English: "Are you not afraid they will see you?" William answers: "I am. But I fear more that Jonathan will one day ask why I did nothing."',
          'William leaves the grain and returns toward the town carrying both relief and guilt.',
        ],
      },
      {
        heading: 'Exterior, new settlement, day',
        beats: [
          'Roger and his followers mark out a rough settlement where different believers must make rules together.',
          'Jonathan worries that disagreement will tear the town apart, but Roger sees forced sameness as the deeper danger.',
          'Roger says in English: "Government may govern conduct. It should not govern the soul." Jonathan asks: "If people believe different things, will the town not break?" Roger answers: "Forced sameness breaks faster."',
          'Narration in English: "Tolerance was not a gentle slogan. It was an institutional risk."',
        ],
      },
      {
        heading: 'Interior, rough council house, night',
        beats: [
          'People of different beliefs argue under lamplight, yet no one is thrown outside the door.',
          'Jonathan writes the word conscience in a notebook while William watches a new kind of order take shape.',
          'William says in English: "Remember this, son. Freedom is not only for people we like."',
          'The window glows in the dark, a small signal that exile has become an experiment.',
        ],
      },
    ],
  },
  9: {
    title: "King Philip's War",
    scenes: [
      {
        heading: 'Exterior, frontier farm, night',
        beats: [
          'A frontier farm burns at night while adult Jonathan drags a bucket and William reaches for an old musket.',
          'Families run toward the blockhouse, not knowing that Native villages are burning too.',
          'Narration in English: "When two homelands overlap, peace becomes a bridge that grows narrower every day."',
          'Firelight turns both fear and revenge into the same color.',
        ],
      },
      {
        heading: 'Exterior, forest, day',
        beats: [
          'Taho and Metacom discuss resistance in the forest while colonial militia search the same woods from the other side.',
          'William encounters Taho between trees; both raise weapons before either can speak.',
          'Metacom says in English: "They say they buy land. They buy away our tomorrow." William says: "Taho." Taho answers: "You have finally come this far."',
          'The standoff shows that friendship cannot survive unlimited expansion unchanged.',
        ],
      },
      {
        heading: 'Exterior, ruins after battle, dusk',
        beats: [
          'Burned homes and villages lie in the same smoke as Jonathan finds a child’s wooden toy in the ashes.',
          'Jonathan asks who won, but the landscape itself refuses the word victory.',
          'Jonathan says in English: "Who won?" William answers: "No one."',
          'Narration in English: "The colonists stood more firmly on the land. Native worlds were torn wider open. Even the victors carried the memory."',
        ],
      },
    ],
  },
  10: {
    title: 'New York, New York',
    scenes: [
      {
        heading: 'Exterior, New Amsterdam harbor, day',
        beats: [
          'Adult Jonathan delivers woodwork to a busy harbor where Dutch, English, Jewish, African, and Indigenous traders cross paths.',
          'The camera follows goods, languages, ledgers, and ships rather than a single church bell.',
          'Narration in English: "Some colonies looked like churches. Some looked like ledgers. This one looked like a market."',
          'Jonathan realizes that a city can connect strangers through need before it connects them through belief.',
        ],
      },
      {
        heading: 'Interior, shop, day',
        beats: [
          'An English officer announces the end of Dutch rule while merchants immediately calculate rent, rights, and survival.',
          'A Dutch merchant and Jewish immigrant test the new order with practical questions rather than grand speeches.',
          'Dutch merchant says in English: "The flag has changed. Will the rent change?" Jewish immigrant asks: "Will the new master let us remain?" Jonathan says: "Here, goods seem to travel farther than blood."',
          'The shop keeps trading even as sovereignty changes hands.',
        ],
      },
      {
        heading: 'Exterior, harbor, dusk',
        beats: [
          'The English flag rises over the harbor while the market noise barely pauses.',
          'A bookkeeper writes the new name, New York, into a ledger as Jonathan writes home.',
          'Bookkeeper says in English: "New name. New York." Jonathan voiceover: "Here they do not ask why you came. They ask what you brought and what you can sell."',
          'The ledger closes like a door, suggesting that commerce can become a civic language.',
        ],
      },
    ],
  },
  11: {
    title: "Penn's Woods",
    scenes: [
      {
        heading: 'Exterior, Pennsylvania forest, day',
        beats: [
          'Jonathan travels a postal road through a new colony and sees William Penn meet a Lenape representative with formal respect.',
          'Quaker settlers stand apart from the more aggressive colonial patterns Jonathan has known.',
          'Narration in English: "The new world held more than one experiment. Some wanted purity, some wanted profit, and some tried to write tolerance into a city’s beginning."',
          'The forest feels open, but survey tools already wait at its edge.',
        ],
      },
      {
        heading: 'Exterior, negotiation clearing, day',
        beats: [
          'A surveyor urges faster expansion while Penn insists that honest dealing must precede settlement.',
          'Jonathan watches a debate between idealism and land hunger unfold in practical terms.',
          'Surveyor says in English: "Mercy will make the land move too slowly." Penn answers: "Deceit will make the city crooked from its first stone."',
          'The Lenape representative listens, measuring whether words can restrain appetite.',
        ],
      },
      {
        heading: 'Exterior, early Philadelphia, dusk',
        beats: [
          'Immigrants of different beliefs lift timber together as streets are marked through the trees.',
          'Jonathan writes home that perhaps a community need not survive by expelling dissenters.',
          'Jonathan voiceover in English: "Father, perhaps a community does not need to keep itself alive by driving out dissent."',
          'Narration in English: "But once land is drawn into lines, even ideals must face a test."',
        ],
      },
    ],
  },
  12: {
    title: 'The Toleration Act',
    scenes: [
      {
        heading: 'Interior, inn, night',
        beats: [
          'Jonathan stops in Maryland and finds travelers arguing over faith beside the fire.',
          'He reads a letter from Ruth that turns theological dispute into a family question.',
          'Ruth voiceover in English: "The child asks why people who pray to the same God are afraid of one another."',
          'The inn’s shared roof becomes a fragile test of coexistence.',
        ],
      },
      {
        heading: 'Interior, Maryland assembly, day',
        beats: [
          'A Maryland legislator proposes legal protection for religious coexistence while merchants and immigrants argue its limits.',
          'The debate is practical: law cannot purify the heart, but it may restrain the hand.',
          'Protestant merchant says in English: "Can tolerance on paper govern the heart?" Catholic immigrant answers: "If not the heart, at least the hand."',
          'Narration in English: "Colonial tolerance was often limited, reversible, and full of calculation. Yet it admitted that difference could not be solved only by expulsion."',
        ],
      },
      {
        heading: 'Exterior, church street, dusk',
        beats: [
          'Two church bells ring one after another on the same street as Jonathan folds Ruth’s letter.',
          'The sound does not create heaven, but it prevents a war for one evening.',
          'Jonathan says in English: "Perhaps law is not paradise. But it can keep a neighbor from becoming an enemy."',
          'The bells overlap, unresolved but possible.',
        ],
      },
    ],
  },
  13: {
    title: 'Rights of Englishmen',
    scenes: [
      {
        heading: 'Interior, tavern, night',
        beats: [
          'Middle-aged Jonathan and young Thomas hear men toast the king and then complain about governors in the same breath.',
          'The tavern is loyal, irritated, and increasingly fluent in the language of rights.',
          'Narration in English: "They were not rebels yet. First they believed themselves to be Englishmen, and Englishmen had rights."',
          'Thomas watches words become weapons before anyone calls them revolutionary.',
        ],
      },
      {
        heading: 'Interior, courtroom, day',
        beats: [
          'A British tax officer demands obedience while a colonial lawyer challenges arbitrary power.',
          'The courtroom becomes a rehearsal for arguments that will later leave the courtroom entirely.',
          'Lawyer says in English: "We obey the king, but our property cannot be taken at will." Tax officer answers: "Parliament represents the whole empire." Lawyer asks: "Then tell me who represents here."',
          'The question hangs longer than the judge wants it to.',
        ],
      },
      {
        heading: 'Interior, Blackwood home, night',
        beats: [
          'Thomas arranges the words rights in metal type while Jonathan watches the boy handle dangerous language.',
          'The family table turns into a small printing bench, linking household life to public argument.',
          'Thomas says in English: "Father, why do these words frighten them?" Jonathan answers: "Because once people say they have rights, it is hard to remain merely obedient."',
          'The type locks into place with a small metallic click.',
        ],
      },
    ],
  },
  14: {
    title: 'Pastoral Song',
    scenes: [
      {
        heading: 'Interior, southern manor, night',
        beats: [
          'A graceful plantation ball unfolds while Jonathan and Thomas wait in a side room after delivering goods.',
          'Through the window they see Cofi carrying firewood, the hidden labor beneath the polished music.',
          'Narration in English: "The southern manor sounded like a pastoral poem. Beneath the poem was labor without a signature."',
          'The dance continues as if the window were not there.',
        ],
      },
      {
        heading: 'Exterior, enslaved quarters, night',
        beats: [
          'The planter’s daughter wanders into the enslaved quarters and sees the wound on Cofi’s hand.',
          'Thomas quietly gives Cofi a strip of cloth, unable to reconcile elegance with injury.',
          'Planter’s daughter says in English: "They say everyone here lives better than in the old world." Cofi answers: "They say many things."',
          'The candlelight in the quarters is honest in a way the ballroom was not.',
        ],
      },
      {
        heading: 'Interior, manor corridor, night',
        beats: [
          'The planter praises civilized life while Jonathan stays silent and Thomas carries the question out of the house.',
          'A cough from outside is swallowed by music inside.',
          'Thomas asks in English: "If they have no freedom, what does our freedom mean?" Jonathan answers: "That is a question you had better not forget."',
          'The dance music covers the distant coughing, but not for Thomas.',
        ],
      },
    ],
  },
  15: {
    title: 'The First American',
    scenes: [
      {
        heading: 'Interior, Philadelphia print shop, day',
        beats: [
          'Young Thomas enters Franklin’s print shop, surrounded by paper, type, postal bags, and practical invention.',
          'Franklin treats information as infrastructure, not decoration.',
          'Franklin says in English: "The faster news travels, the less the colonies feel like islands."',
          'Narration in English: "Before America existed, a feeling appeared: scattered people might share a common fate."',
        ],
      },
      {
        heading: 'Exterior, Philadelphia streets, day',
        beats: [
          'Franklin moves between fire company, library, postal business, and civic errands while Thomas struggles to name his profession.',
          'The city becomes a machine of voluntary cooperation.',
          'Thomas asks in English: "Sir, are you a printer, a scientist, or an official?" Franklin answers: "If the city is on fire, titles will not carry water."',
          'Thomas sees public spirit as labor rather than ceremony.',
        ],
      },
      {
        heading: 'Interior, post station, night',
        beats: [
          'Thomas sorts letters by colony and sees the map turn into crossing lines.',
          'Jonathan asks what he sees, and Thomas recognizes connection before nationhood.',
          'Jonathan asks in English: "What do you see?" Thomas answers: "Roads. And people after the roads are joined."',
          'The postal lines glow in lamplight like an early outline of identity.',
        ],
      },
    ],
  },
  16: {
    title: 'The Hat Dispute',
    scenes: [
      {
        heading: 'Interior, hatter shop, day',
        beats: [
          'Thomas delivers post to a hatter just as a British merchant explains imperial restrictions on colonial manufacturing.',
          'The hatter’s workshop becomes a small battlefield between skill and regulation.',
          'Hatter says in English: "I can make hats but cannot freely sell them?" British merchant answers: "The empire has its arrangements."',
          'Narration in English: "Empire did not exist only on maps. It entered workshops, kitchens, and ledgers."',
        ],
      },
      {
        heading: 'Interior, Blackwood home, night',
        beats: [
          'Ruth keeps household accounts and notices the price of British goods rising while Thomas dismisses it as a small matter.',
          'The family ledger turns imperial policy into dinner-table pressure.',
          'Ruth says in English: "Men talk of rights in taverns. Women see what rights cost in the ledger." Thomas says: "It is only hats." Ruth answers: "It is never only hats."',
          'The account book becomes an inheritance of political sight.',
        ],
      },
      {
        heading: 'Interior, future Boston room, night',
        beats: [
          'Flash-forward: young Eliza opens the old household ledger and finds Ruth’s note in the margin.',
          'The page links grandmother and granddaughter across a rising imperial crisis.',
          'Eliza says in English: "Grandmother was right. The empire raises the price first, then explains itself."',
          'The page turns to the word tax, pulling the story toward revolution.',
        ],
      },
    ],
  },
  17: {
    title: 'French and Indian War',
    scenes: [
      {
        heading: 'Exterior, Ohio Valley, misty morning',
        beats: [
          'Thomas carries supplies as colonial militia move through the Ohio Valley under young Washington’s command.',
          'The forest makes European military habits feel clumsy and exposed.',
          'Narration in English: "This war belonged to the British and French empires, yet it trained the people who would later resist empire."',
          'Washington studies the trees as if the land itself is teaching tactics.',
        ],
      },
      {
        heading: 'Exterior, forest battlefield, day',
        beats: [
          'A British officer mocks colonial militia while Washington understands that survival here requires different rules.',
          'Gunfire erupts; the line breaks; Thomas drags a wounded man through smoke and leaves.',
          'British officer says in English: "You only know how to hide behind trees." Washington answers: "In this forest, the living know the rules."',
          'The chaos gives colonial fighters experience that official rank refuses to respect.',
        ],
      },
      {
        heading: 'Interior, camp tent, night',
        beats: [
          'Thomas writes home under canvas while Washington stares at an expanding war map.',
          'British contempt, colonial service, and frontier violence begin to mix into future resentment.',
          'Thomas voiceover in English: "We fight for Britain, but British officers look at us as if we are borrowed tools."',
          'The map widens, showing that victory will leave debts, borders, and unfinished anger.',
        ],
      },
    ],
  },
  18: {
    title: 'Journey West',
    scenes: [
      {
        heading: 'Exterior, Appalachian pass, day',
        beats: [
          'A frontier family pushes west through the mountains as Thomas carries postal bags past a newly posted royal proclamation.',
          'The notice forbids settlement beyond the line, turning victory into a barrier.',
          'Frontier farmer says in English: "We fought for the empire, and now we cannot go to the land we won?"',
          'Narration in English: "Victory did not bring satisfaction. It brought a boundary."',
        ],
      },
      {
        heading: 'Exterior, notice board, day',
        beats: [
          'A British official explains that the line prevents another war while a land speculator turns frustration into accusation.',
          'Thomas sees both the fear of conflict and the hunger for land.',
          'Land speculator says in English: "London fears you owning your future." Thomas says: "Perhaps they fear another war." Frontier farmer answers: "Then why are we always the ones told to stop?"',
          'The crowd does not tear down the notice, but they stop believing it is neutral.',
        ],
      },
      {
        heading: 'Interior, Blackwood home, night',
        beats: [
          'Thomas returns with the torn proclamation; young Eliza studies it like an object with more power than paper should have.',
          'Her question links household curiosity to the coming crisis over land and authority.',
          'Eliza asks in English: "Can paper stop people?" Thomas answers: "Not people who want land. Not people afraid of losing it."',
          'The proclamation lies on the table between desire and restraint.',
        ],
      },
    ],
  },
  19: {
    title: 'Americans',
    scenes: [
      {
        heading: 'Interior, Philadelphia meeting room, day',
        beats: [
          'Colonial representatives argue like thirteen difficult neighbors while Franklin tries to make cooperation sound practical.',
          'Thomas delivers papers; young Nathan watches adults struggle to say we without fully believing it.',
          'Narration in English: "The thirteen colonies were like thirteen neighbors with different tempers. Under common pressure, they began to practice the word we."',
          'Franklin’s patience turns disagreement into the first outline of shared identity.',
        ],
      },
      {
        heading: 'Exterior, Philadelphia street, day',
        beats: [
          'Merchants discuss taxes, farmers discuss land, printers discuss censorship, and Nathan hears one pattern inside many complaints.',
          'Thomas helps him connect the direction of pressure to the birth of a common grievance.',
          'Nathan asks in English: "They complain about different things. Why does it sound like the same thing?" Thomas answers: "Because the hand reaching toward them comes from the same direction."',
          'Street noise becomes political music before anyone calls it revolution.',
        ],
      },
      {
        heading: 'Interior, Blackwood home, night',
        beats: [
          'Eliza organizes accounts while Nathan plays with metal type and Thomas reads new tax news from London.',
          'The next generation inherits both the ledger and the press.',
          'Eliza says in English: "Do not call every complaint a revolution." Nathan asks: "Then when is it one?" Thomas answers: "Perhaps soon."',
          'The word soon lands like a door opening into the second season.',
        ],
      },
    ],
  },
};

function makeGroupPrompt(epNo, episodeTitle, groupNo, scene, beat, phaseIndex) {
  const phaseNames = [
    'establishing beat',
    'central action beat',
    'dialogue and reaction beat',
    'emotional turn or hook beat',
  ];
  return [
    `EP${String(epNo).padStart(2, '0')}-G${String(groupNo).padStart(2, '0')}, ${style}.`,
    `Episode ${epNo} "${episodeTitle}", ${scene.heading}.`,
    `Group purpose: ${phaseNames[phaseIndex]}.`,
    `Storyboard beat: ${beat}`,
    characterLine,
    runningLines,
    'Dialogue and narration must be spoken in natural English only. Do not include Chinese speech, Chinese narration, subtitles, captions, or on-screen text.',
    'Audio: natural historical ambience, restrained music only when needed, clear English dialogue when characters speak.',
  ].join(' ');
}

function buildRevisedGroups(epNo, existingGroups = []) {
  const plan = plans[epNo];
  if (!plan) return [];
  const groups = [];
  for (let sceneIndex = 0; sceneIndex < plan.scenes.length; sceneIndex += 1) {
    const scene = plan.scenes[sceneIndex];
    for (let phaseIndex = 0; phaseIndex < 4; phaseIndex += 1) {
      const groupNo = sceneIndex * 4 + phaseIndex + 1;
      const groupId = `G${String(groupNo).padStart(2, '0')}`;
      const existing = existingGroups.find((group) => group.group === groupId) || {};
      const beat = scene.beats[phaseIndex];
      groups.push({
        episode: `EP${String(epNo).padStart(2, '0')}`,
        episodeNumber: epNo,
        group: groupId,
        title: `${plan.title} / ${scene.heading} / ${phaseIndex + 1}`,
        sceneHeading: scene.heading,
        durationSeconds: 15,
        storyboardBeat: beat,
        prompt: makeGroupPrompt(epNo, plan.title, groupNo, scene, beat, phaseIndex),
        imageUrls: existing.imageUrls || [],
        originalPrompt: existing.prompt || '',
        originalTaskNo: existing.taskNo || '',
        originalStatus: existing.status || '',
        localPath: existing.localPath || '',
        relPath: existing.relPath || '',
      });
    }
  }
  return groups;
}

async function main() {
  const data = JSON.parse(await readFile(DATA_PATH, 'utf8'));
  const revised = {
    generatedAt: new Date().toISOString(),
    language: 'en',
    note: 'Revised EP04-EP19 storyboard and generation prompts. Original submitted prompts are kept separately for audit.',
    episodes: [],
  };
  for (const episode of data.episodes) {
    const epNo = Number(episode.epNo);
    const plan = plans[epNo];
    if (!plan) continue;
    const groups = buildRevisedGroups(epNo, episode.groups || []);
    const groupedByScene = plan.scenes.map((scene, index) => {
      const start = index * 4;
      return {
        index: index + 1,
        sceneHeading: scene.heading,
        groups: groups.slice(start, start + 4).map((group) => group.group),
        storyBeats: scene.beats,
      };
    });
    revised.episodes.push({
      epNo,
      episodeLabel: `EP${String(epNo).padStart(2, '0')}`,
      title: plan.title,
      storyboard: {
        source: 'revised-storyboards-en',
        groupedByScene,
        groups,
      },
    });
    episode.revisedStoryboard = {
      source: 'revised-storyboards-en',
      groupedByScene,
      groups,
    };
  }
  data.revisedStoryboardManifest = OUT_PATH;
  data.generatedAt = new Date().toISOString();
  await writeFile(OUT_PATH, `${JSON.stringify(revised, null, 2)}\n`, 'utf8');
  await writeFile(DATA_PATH, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify({
    ok: true,
    outPath: OUT_PATH,
    episodes: revised.episodes.length,
    groups: revised.episodes.reduce((sum, episode) => sum + episode.storyboard.groups.length, 0),
  }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
