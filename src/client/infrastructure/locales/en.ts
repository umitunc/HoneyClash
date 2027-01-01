export const en = {
  // Page & Brand
  'page.title': 'HoneyClash Online — 3D 1v1 Hive Duel',
  'brand.tag': '1v1 REAL-TIME HIVE DUEL',
  'brand.titleMain': 'HONEYCLASH',
  'brand.titleAccent': 'ONLINE',
  'brand.sub': 'Gather nectar, fly home, and sting honey raiders!',

  // Connection & FPS
  'net.connecting': 'Connecting...',
  'net.connected': 'WS Online',
  'net.reconnecting': 'Reconnecting...',

  // Lobby
  'lobby.nicknameLabel': 'Bee Name',
  'lobby.nicknamePlaceholder': 'Player Name',
  'lobby.defaultName': 'HoneyBee',
  'lobby.durationLabel': 'Match Duration',
  'lobby.secShort': '{sec}s',
  'lobby.quickMatch': 'ONLINE',
  'lobby.privateRoomDivider': 'Private Room',
  'lobby.createRoom': 'Create Room',
  'lobby.roomCodePlaceholder': 'CODE',
  'lobby.joinRoom': 'Join',
  'lobby.soloDivider': 'Single Player',
  'lobby.diffEasy': 'Easy',
  'lobby.diffNormal': 'Normal',
  'lobby.diffHard': 'Hard',
  'lobby.playVsAi': "LET'S PLAY",
  'lobby.enterCodeError': 'Please enter a 4-character room code.',

  // Waiting
  'wait.searchingTitle': 'SEARCHING FOR OPPONENT...',
  'wait.searchingSub': 'The 3-2-1 duel starts automatically once two players connect.',
  'wait.roomTitle': 'WAITING FOR FRIEND...',
  'wait.roomSub': 'Share this room code with your opponent:',
  'wait.roomCodeLabel': 'ROOM CODE:',
  'wait.copy': 'Copy',
  'wait.copied': 'Code copied: {code}',
  'wait.cancel': 'CANCEL',

  // Countdown & Teams
  'team.left': 'LEFT HIVE (GOLD)',
  'team.right': 'RIGHT HIVE (TURQUOISE)',
  'countdown.go': 'GO!',

  // HUD
  'hud.leftHive': 'LEFT HIVE',
  'hud.rightHive': 'RIGHT HIVE',
  'hud.raiderAlert': 'HIVE ATTACK! STING THE HAND! (+15)',
  'hud.hpLabel': 'HEALTH',
  'hud.respawning': 'RESPAWNING ({sec}s)',
  'hud.pollenLabel': 'POLLEN BASKET',
  'hud.flowerDaisy': 'Daisy 1x',
  'hud.flowerLavender': 'Lavender 1.5x',
  'hud.flowerPoppy': 'Poppy 2x',
  'hud.flowerSunflower': 'Sunflower 3x',
  'hud.controls1': 'WASD Fly · Shift Turbo',
  'hud.controls2': 'Arrow Keys / Drag Mouse: Camera Angle',
  'hud.controls3': 'Space/E Up · C/Q Down · F Land · G Return Home',
  'hud.controls4': 'X / Right Click: Sting · Wheel: Zoom',

  // Action Buttons
  'action.homeTitle': 'RETURN HOME',
  'action.homeReady': 'TURBO READY!',
  'action.homeFlying': 'TURBO FLIGHT!',
  'action.homeCharging': '{pct}% CHARGING',
  'action.landTitle': 'LAND',
  'action.landSub': 'FLOWER',
  'action.stingTitle': 'STING',
  'action.stingReady': 'READY',
  'action.musicTitle': 'Music On / Off',
  'action.muteTitle': 'Sound Effects On / Off',
  'action.helpTitle': 'Controls (H)',
  'action.touchTitle': 'Touch Controls',
  'touch.home': 'HIVE',
  'touch.land': 'LAND',
  'touch.sting': 'STING',

  // Toasts
  'toast.honeyBanked': '+{amount} Honey banked to your hive!',
  'toast.raiderSpawn': 'A honey raider is climbing your tree! Sting the hand!',
  'toast.raiderStung': 'Hand Stung! +{bonus} Honey Bonus!',
  'toast.beeStungByMe': 'Opponent Stung! (-{damage} HP, {hp} left)',
  'toast.beeStungMe': 'You were stung! (-{damage} HP)',
  'toast.beeKilledByMe': 'Opponent Eliminated! (-{hp} HP)',
  'toast.beeKilledMe': 'You were stung! Respawning at your hive...',
  'toast.homeBoost': 'TURBO RETURN TO HIVE!',

  // Results
  'result.kicker': 'DUEL COMPLETE',
  'result.draw': 'IT IS A DRAW!',
  'result.leftWinYou': 'LEFT HIVE WINS!',
  'result.rightWinYou': 'RIGHT HIVE WINS!',
  'result.leftWin': 'LEFT HIVE WINS',
  'result.rightWin': 'RIGHT HIVE WINS',
  'result.honeyUnit': '{score} HONEY',
  'result.statFlowers': 'Flowers Harvested',
  'result.statHands': 'Raider Hands Stung',
  'result.statDuration': 'Match Duration',
  'result.rematch': 'PLAY AGAIN',
  'result.backLobby': 'BACK TO LOBBY',

  // Bot display labels
  'bot.easy': 'CPU (Easy)',
  'bot.normal': 'CPU (Normal)',
  'bot.hard': 'CPU (Hard)',
} as const;

export type TranslationKey = keyof typeof en;
