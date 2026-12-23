/**
 * public/js/copy.js
 * Purpose:  ALL the words in the app. Edit text here without touching any other file.
 * Used by:  every screen and component.
 * Depends:  config.js (app name).
 *
 * Voice: warm, playful, short sentences, a little teasing. Never corporate.
 * Some entries are functions because they mention a name: copy.today.waitingOn('Lynn').
 */

import { APP_NAME } from './config.js';

export const copy = {
  appName: APP_NAME,
  logo: 'HalfWay', // the wordmark on the startup screens (set in Architects Daughter)
  partnerFallback: 'your person',

  welcome: {
    line: 'A tiny daily ritual for two people who are far apart.',
    start: 'Sign up',
    login: 'I already have an account',
  },

  name: {
    title: 'What should we call you?',
    lede: 'This is the name your person sees.',
    label: 'Your name',
    next: "That's me",
    errorEmpty: 'Type a name first. Nicknames count.',
  },

  choice: {
    title: 'Starting this, or joining in?',
    createTitle: 'Start our space',
    createLine: 'You get a code to send to your person.',
    joinTitle: 'I have a code',
    joinLine: 'Your person already started one.',
  },

  code: {
    title: 'Got the code?',
    lede: 'Four letters or numbers from your person. Pasting works too.',
    label: 'Couple code',
    next: 'Join them',
    errorShort: 'That needs 4 letters or numbers.',
  },

  timezone: {
    title: (city) => `We think you're in ${city}, right?`,
    titleFallback: "Where's your clock?",
    yes: "Yes, that's me",
    change: 'Pick a different one',
    searchLabel: 'Search for a city',
    searchPlaceholder: 'Try "Chicago" or "Tokyo"',
    noMatches: 'No matches. Try the nearest big city.',
    ruleTitle: 'How the day works',
    ruleBody:
      "Your daily question switches once the new day has started for both of you, so it follows whoever's clock is furthest behind. Nobody gets tomorrow's question early.",
    back: 'Keep my current one',
  },

  account: {
    title: 'Make your login',
    lede: "Use these to sign in on any phone. Pick a password you don't use anywhere else.",
    emailLabel: 'Email',
    passwordLabel: 'Password (4+ characters)',
    confirmLabel: 'Type the password again',
    mismatch: "Those passwords don't match yet.",
    next: 'Create my account',
    hint: 'Add your email and matching passwords.',
  },

  together: {
    title: 'When did you two get together?',
    lede: "Totally optional. We'll use it for little anniversary events later.",
    ledeJoiner: "Your partner skipped this one, so you can add it if you know the date. Totally optional.",
    label: 'Our day',
    next: 'Continue',
    skip: 'Skip for now',
  },

  share: {
    title: 'Send this to your person',
    lede: 'Your first question appears the moment they join.',
    back: 'Back',
    codeLabel: 'Your couple code',
    copy: 'Copy code',
    copied: 'Copied',
    share: 'Share',
    shareText: (code) => `Join me on ${APP_NAME}. Our code is ${code}`,
    waiting: 'Waiting for them to join...',
    joined: (name) => `${name} is in!`,
    joinedLine: "Look at that. You're a pair now.",
    insideInstead: "I'll wait inside",
    partnerHasCode: 'Never mind, my partner has a code instead',
  },

  // The category toggles (sign-up and Settings). The category NAMES come from server/config.js, not from here.
  categories: {
    title: 'What do you want to talk about?',
    lede: "Pick the kinds of questions you two get. You can change this any time in Settings.",
    ledeJoiner: (name) => `${name} chose these for you both. You can change them any time in Settings, and changes start the next day.`,
    ledeJoinerAlone: 'Your partner chose these for you both. You can change them any time in Settings, and changes start the next day.',
    next: 'Continue',
    nextJoiner: 'Sounds good',
    needOne: 'Keep at least one category turned on.',
    loading: 'Loading the categories...',
    loadFailed: "Couldn't load the categories.",
    retry: 'Try again',
    // Settings
    label: 'Question categories',
    note: (name) => `Changes start tomorrow, and ${name} will be told.`,
    noteAlone: 'Changes start tomorrow.',
    save: 'Save changes',
    saved: 'Saved. The new categories start tomorrow.',
    unchanged: 'Nothing to save yet.',
    waitingMine: 'Saved. This selection starts tomorrow.',
    waitingTheirs: (name) => `${name} changed these. This selection starts tomorrow.`,
    todayUses: (names) => `Today still uses: ${names}.`,
    changedToast: (name) => `${name} changed your question categories. They start tomorrow.`,
    reshuffle: "Reshuffle today's questions",
    reshuffleDone: 'Fresh questions are ready on the Today tab.',
    reshuffleDirty: 'Save your changes first, then reshuffle will use them.',
    reshuffleLocked: "Today's question is already picked.",
    reshuffleNoDay: 'Available once your partner has joined.',
    reshuffleNote: 'Draws new choices from your newest selection.',
  },

  a2hs: {
    title: 'Put us on your home screen!',
    ledeBefore: "Sorry, but we don't support a mobile ",
    ledeUnderline: 'web version',
    ledeAfter: ' of this app yet~. Please add us to the home screen or visit us on a computer',
    toggleLabel: 'Choose your phone',
    platforms: {
      iphone: {
        label: 'iPhone',
        sheetPrimary: 'Add to Home Screen',
        sheetSecondary: 'Add Bookmark',
        steps: [
          ['Open this page in Safari and tap the 3 lines ', { icon: 'menu' }, ' to the left of the URL'],
          ['Click "Share" ', { icon: 'share' }],
          'Scroll down and choose "Add to Home Screen"',
          'Click "Add"',
        ],
      },
      android: {
        label: 'Android',
        sheetPrimary: 'Add to home screen',
        sheetSecondary: 'Add to bookmarks',
        steps: [
          'Open this page in Chrome and tap the ⋮ menu at the top right.',
          'Tap "Add to home screen" or "Install app".',
          'Tap "Install", then open Halfway from your home screen.',
        ],
      },
    },
    next: 'This is a computer - Continue',
  },

  finish: {
    title: (name) => `You're in, ${name}.`,
    lede: "Let's see what today's question is.",
    go: "Show me today's question",
  },

  login: {
    title: 'Welcome Back~',
    lede: 'Sign in with the email and password you made. Your old phone will be signed out.',
    next: 'Log me in',
    emailLabel: 'Email',
    passwordLabel: 'Password',
  },

  today: {
    waitingTitle: 'Your space is ready',
    waitingLede: 'Send your person this code. The first question shows up the moment they join.',
    choosingTitle: "Today's question",
    choosingLede: 'Pick one. First tap decides for both of you.',
    pickedByMe: 'You picked this one',
    pickedBy: (name) => `${name} picked this one`,
    answeringLede: (name) => `Take your time. ${name} can't see it until they answer too.`,
    chatDivider: 'Now talk about it',
    sealedTitle: (name) => `${name}'s answer is sealed`,
    sealedLine: (name) => `waiting on ${name}... probably thinking about it.`,
    sealedChatNote: (name) => `${name} will see anything you write here once they answer.`,
    sealedLineOpening: 'Opening...',
    composerAnswer: 'Say it your way...',
    composerChat: 'Say something...',
    send: 'Send',
    sending: 'sending...',
    queued: 'waiting for connection...',
    failed: "didn't send. Tap to retry",
    edited: 'edited',
    edit: 'Edit',
    save: 'Save',
    cancel: 'Cancel',
    editLabel: 'Edit your message',
    partnerJoined: (name) => `${name} just joined. Pick a question!`,
    dayRolled: 'A new day, a new question.',
    loading: 'Loading today...',
  },

  chip: {
    notPicked: (name) => `${name} hasn't picked`,
    thinking: (name) => `${name} is thinking`,
    answered: (name) => `${name} answered`,
    inChat: (name) => `${name} is here`,
    alone: 'Just you for now',
  },

  // Playful nudges, one per depth level (see DEPTH_LEVELS in config.js).
  depth: [
    { label: 'Just a spark', pip: 'curious' },
    { label: 'Getting somewhere', pip: 'happy' },
    { label: "Now we're talking", pip: 'happy' },
    { label: 'Okay, a whole story', pip: 'celebrating' },
  ],
  depthNudges: [
    'A few more words and it gets interesting.',
    'Keep going. What was that like?',
    "You're warming up. One more detail?",
    "She's going to love reading this.",
  ],

  tabs: {
    label: 'Main',
    today: 'Today',
    messages: 'Messages',
    settings: 'Settings',
  },

  history: {
    title: 'Messages',
    lede: 'Every question you have talked through, newest first.',
    emptyTitle: 'Nothing here yet',
    emptyLine: 'Once a day has passed, its question and your answers are kept here.',
    you: 'You',
    skippedMine: 'You skipped this one.',
    sealedTheirs: (name) => `${name} answered, but you didn't, so it stays sealed.`,
    waitedTheirs: (name) => `${name} didn't answer this one.`,
    noneAnswered: 'Nobody answered this one.',
    showChat: (n) => (n === 1 ? 'Read 1 more message' : `Read ${n} more messages`),
    hideChat: 'Hide messages',
    older: 'Older days',
    loading: 'Loading...',
    failed: "Couldn't load these. Check your connection and try again.",
    retry: 'Try again',
  },

  settings: {
    title: 'Settings',
    lede: 'Just the essentials, for now.',
    open: 'Open settings',
    name: 'Your name',
    saveName: 'Save name',
    nameSaved: 'Name saved',
    timezone: 'Your time zone',
    changeZone: 'Change',
    zoneSaved: 'Time zone saved',
    code: 'Couple code',
    done: 'Done',
    logOut: 'Log out',
    nameNote: 'Your name is also part of how you sign back in on a new phone.',
    look: 'Look',
    lookNew: 'Soft violet',
    lookNewLine: 'The new look',
    lookClassic: 'Classic dark',
    lookClassicLine: 'The original',
    lookNote: 'Only changes how the app looks on this phone.',
  },

  push: {
    promptTitle: 'Stay in the loop',
    promptLede: (name) => `Get a little nudge when ${name} picks a question, answers, or writes to you. Nothing you write ever shows on the lock screen.`,
    promptLedeAlone: 'Get a little nudge when your person picks a question, answers, or writes to you. Nothing you write ever shows on the lock screen.',
    turnOn: 'Turn on notifications',
    notNow: 'Not now',
    working: 'One moment...',
    nowOn: 'Notifications are on',
    nowOff: 'Notifications are off on this phone',
    installTitle: 'One more step for notifications',
    installLede: 'On iPhone, notifications only work from the Home Screen app.',
    installSteps: ['Tap the Share button in Safari.', 'Choose "Add to Home Screen".', 'Open Halfway from your Home Screen and turn notifications on in Settings.'],
    gotIt: 'Got it',
    // Settings
    title: 'Notifications',
    statusOn: 'On for this phone.',
    turnOff: 'Turn off notifications',
    unsupported: "This browser can't receive notifications.",
    needsInstall: 'On iPhone, add Halfway to your Home Screen first (Share, then Add to Home Screen), then open it from there.',
    denied: "Notifications are blocked for Halfway. You can allow them in your phone's settings, under Notifications.",
    loading: 'Checking...',
    loadFailed: "Couldn't check notifications. Try again in a moment.",
    kinds: {
      partnerMessage: (name) => `${name} sends a message`,
      reminder: "A reminder if you haven't answered yet",
    },
    test: 'Send a test notification',
    testSent: 'Test sent. It should arrive in a moment.',
    testFailed: "The test didn't get through. Try turning notifications off and on again.",
  },

  conn: {
    reconnecting: 'Reconnecting...',
    offline: 'No connection. Your words are safe on this phone.',
  },

  wake: {
    title: 'Waking the server up',
    lines: [
      'Free servers nap when nobody is around.',
      'Usually under a minute.',
      'Stretching... yawning... almost.',
      'Still here, still trying.',
    ],
    tries: (n) => (n <= 1 ? 'Trying now...' : `Tried ${n} times so far`),
  },

  splash: 'One sec...',

  error: {
    title: 'Something broke on our side',
    line: 'Try again in a moment.',
    retry: 'Try again',
    startup: 'The server started but could not reach its database.',
    startupHint: 'Check the Cloudflare logs. docs/DEBUGGING.md has the steps.',
    generic: 'Something went wrong. Try again in a moment.',
  },

  // Friendlier wording for server error codes; unknown codes fall back to the server's message.
  errors: {
    offline: 'No connection right now. Try again in a moment.',
    timeout: 'That took too long. Try again.',
    code_not_found: "Hmm, that code isn't a match. Double-check it with your person.",
    code_locked: 'That couple already has two people, so the code is locked.',
    name_taken: 'Your person already uses that name. Try a nickname?',
    email_taken: 'That email already has an account. Try logging in instead.',
    login_failed: "That email and password don't match. Check both and try again.",
    rate_limited: 'Too many tries. Take a breather, then try again.',
    already_chosen: 'Someone beat you to it.',
    day_changed: 'A new day just started.',
    answer_first: 'Write your answer first, then you can chat.',
    already_answered: "You've already answered. Edit it instead.",
    bad_request: 'Something looked off with that. Check it and try again.',
    auth_failed: "This phone isn't signed in any more.",
    server_error: 'Something went wrong on our side. Try again in a moment.',
    push_denied: "Notifications are blocked. You can allow them in your phone's settings.",
    push_unsupported: "This phone can't get notifications here.",
    push_unavailable: "Notifications aren't set up on the server yet.",
    not_subscribed: "This phone isn't signed up for notifications yet.",
    signed_in_elsewhere: 'You signed in on another phone, so this one was signed out.',
    no_categories: 'Keep at least one category turned on.',
    categories_empty: "Those categories don't have any questions yet. Turn on at least one that does.",
    reshuffle_locked: "Today's question is already picked, so there's nothing to reshuffle.",
  },

  ios: {
    iosShare: 'Share',
  },
};

/** Friendly text for an error object from the server or the socket client. */
export function errorText(err) {
  if (!err) return copy.error.generic;
  return copy.errors[err.code] || err.message || copy.error.generic;
}
