import { mkdirSync, writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'

// Original, aligned 128 × 112 prototype illustrations. Coordinates are on the native pixel grid.
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
  return value >>> 0
})

function chunk(type, payload) {
  const content = Buffer.concat([Buffer.from(type), payload])
  let crc = 0xffffffff
  for (const byte of content) crc = crcTable[(crc ^ byte) & 255] ^ (crc >>> 8)
  const envelope = Buffer.alloc(8)
  envelope.writeUInt32BE(payload.length, 0)
  envelope.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 4)
  return Buffer.concat([envelope.subarray(0, 4), content, envelope.subarray(4)])
}

function canvas(width, height) {
  const pixels = Buffer.alloc((width * 4 + 1) * height)
  const colors = new Map()
  const pixel = (x, y, color) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return
    if (!colors.has(color)) colors.set(color, Buffer.from(color + 'ff', 'hex'))
    colors.get(color).copy(pixels, y * (width * 4 + 1) + x * 4 + 1)
  }
  const rect = (color, x, y, w, h) => {
    for (let iy = y; iy < y + h; iy++) {
      for (let ix = x; ix < x + w; ix++) pixel(ix, iy, color)
    }
  }
  const poly = (color, ...points) => {
    const xs = points.map(([x]) => x)
    const ys = points.map(([, y]) => y)
    for (let y = Math.min(...ys); y < Math.max(...ys); y++) {
      for (let x = Math.min(...xs); x < Math.max(...xs); x++) {
        let inside = false
        for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
          const [a, b] = points[i]
          const [c, d] = points[j]
          if ((b > y) !== (d > y) && x < ((c - a) * (y - b)) / (d - b) + a) inside = !inside
        }
        if (inside) pixel(x, y, color)
      }
    }
  }
  const save = (path) => {
    const header = Buffer.alloc(13)
    header.writeUInt32BE(width)
    header.writeUInt32BE(height, 4)
    header[8] = 8
    header[9] = 6
    writeFileSync(path, Buffer.concat([
      Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', header),
      chunk('IDAT', deflateSync(pixels)), chunk('IEND', Buffer.alloc(0)),
    ]))
  }
  return { rect, poly, save }
}

function portrait(character, frame) {
  const { rect, poly, save } = canvas(128, 112)
  const sarah = character === 'sarah'
  const outline = sarah ? '211827' : '1a1c2a'
  const hair = sarah ? '312332' : '252738'
  const hairMid = sarah ? '493042' : '34384c'
  const hairLight = sarah ? '654653' : '484b60'
  const skinDark = sarah ? '9a514c' : '985343'
  const skinShade = sarah ? 'c27565' : 'bd7254'
  const skin = sarah ? 'e6a181' : 'dc9670'
  const skinLight = sarah ? 'f1b188' : 'edaa81'
  const skinBright = sarah ? 'f6c19a' : 'f5ba91'

  if (sarah) {
    poly(outline, [32, 84], [33, 38], [38, 22], [49, 13], [62, 10], [76, 12], [89, 22], [94, 36], [95, 70], [102, 93], [98, 105], [26, 106])
    poly(hair, [37, 38], [42, 26], [64, 17], [83, 25], [91, 41], [92, 72], [100, 95], [96, 101], [30, 104], [31, 91])
    poly(hairMid, [39, 45], [46, 39], [45, 76], [36, 89], [34, 97], [31, 91], [37, 67])
    poly(hairMid, [83, 40], [87, 43], [89, 75], [96, 88], [96, 97], [92, 100], [87, 83])
  } else {
    poly(outline, [36, 51], [36, 34], [40, 23], [45, 17], [51, 15], [48, 12], [60, 11], [71, 10], [82, 14], [90, 23], [94, 38], [92, 56], [83, 67], [43, 66])
    poly(hair, [38, 50], [39, 32], [47, 23], [55, 17], [63, 13], [77, 14], [85, 17], [90, 30], [91, 46], [83, 58], [42, 55])
  }

  poly('161928', [13, 112], [15, 99], [23, 91], [38, 85], [51, 80], [76, 80], [91, 85], [107, 91], [114, 99], [117, 112])
  poly(sarah ? '2c2c42' : '262e46', [15, 112], [17, 100], [24, 94], [41, 87], [54, 82], [75, 83], [92, 88], [107, 94], [113, 102], [115, 112])
  poly('343d57', [18, 105], [24, 97], [43, 90], [52, 88], [48, 98], [54, 112], [23, 112], [24, 104], [28, 101], [24, 101])
  poly('1d2337', [82, 89], [100, 94], [110, 103], [112, 112], [102, 112], [101, 104], [96, 101], [99, 112], [79, 112])
  poly('4b4b62', [24, 96], [40, 90], [43, 90], [43, 92], [28, 97], [24, 100])
  poly('3a3d55', [86, 89], [104, 96], [107, 99], [99, 96], [85, 92])
  poly(skinDark, [52, 68], [76, 68], [75, 79], [81, 85], [77, 94], [64, 98], [49, 92], [47, 85], [52, 80])
  poly(skinShade, [55, 72], [72, 72], [72, 81], [75, 86], [65, 94], [54, 87])
  poly(skin, [58, 77], [67, 80], [68, 85], [73, 86], [65, 91], [54, 87], [55, 81])
  poly('c0b6ba', [50, 84], [64, 93], [78, 84], [79, 96], [74, 112], [55, 112], [51, 98])
  poly('eae0d6', [50, 85], [63, 93], [57, 102], [50, 97], [48, 91])
  poly('fff0db', [50, 86], [61, 93], [56, 97], [50, 93])
  poly('e0d4d0', [78, 85], [65, 93], [72, 102], [79, 97], [81, 91])
  poly('f0e5d9', [76, 87], [67, 93], [72, 98], [77, 94])
  poly('eee5dc', [64, 94], [69, 101], [69, 112], [60, 112], [60, 101])
  rect('a6a1ac', 64, 104, 2, 2)
  rect('a6a1ac', 64, 110, 2, 2)
  poly('414765', [49, 85], [54, 99], [58, 112], [51, 112], [41, 99], [46, 96], [42, 92])
  poly('373d58', [79, 85], [86, 93], [82, 97], [87, 100], [77, 112], [71, 112], [75, 96])
  rect('151c30', 90, 104, 9, 2)
  rect('4b4b61', 91, 104, 8, 1)

  // Ears, face contour and planes of the face.
  poly(outline, [39, 46], [45, 45], [84, 45], [90, 47], [90, 57], [87, 62], [84, 64], [83, 70], [75, 77], [68, 81], [60, 81], [53, 78], [46, 72], [43, 65], [40, 64], [37, 58], [37, 49])
  poly(skinShade, [39, 49], [46, 48], [46, 64], [42, 61], [39, 57])
  poly(skinDark, [40, 52], [45, 52], [45, 58], [42, 58])
  poly(skinShade, [84, 48], [88, 49], [88, 56], [85, 61], [82, 62], [83, 51])
  rect(skinDark, 85, 53, 2, 5)
  poly(skin, [43, 35], [48, 27], [54, 23], [74, 23], [83, 29], [87, 42], [84, 60], [82, 68], [76, 74], [68, 79], [61, 79], [54, 76], [48, 71], [45, 64], [42, 52])
  poly(skinShade, [43, 36], [49, 31], [47, 45], [47, 54], [50, 63], [51, 69], [58, 75], [63, 77], [71, 76], [77, 72], [81, 67], [83, 57], [82, 49], [81, 35], [86, 36], [86, 52], [84, 61], [81, 70], [73, 76], [68, 79], [60, 79], [54, 76], [48, 71], [45, 64], [42, 51])
  poly(skinLight, [51, 36], [56, 31], [68, 29], [77, 34], [80, 41], [75, 45], [68, 44], [63, 48], [57, 44], [49, 45])
  poly(skinLight, [50, 53], [57, 52], [61, 56], [59, 61], [52, 63], [49, 60])
  poly(skinLight, [71, 53], [78, 53], [81, 58], [79, 62], [72, 62], [69, 58])
  poly(skinLight, [55, 68], [62, 66], [68, 67], [74, 69], [72, 73], [66, 76], [60, 75], [56, 73])
  rect(skinBright, 60, 73, 8, 1)
  poly(skinBright, [63, 45], [66, 45], [66, 53], [69, 57], [65, 59], [61, 57], [63, 52])
  poly(skinShade, [61, 56], [64, 58], [67, 58], [69, 56], [70, 59], [67, 61], [62, 60], [60, 58])
  rect(skinDark, 62, 59, 2, 1)

  if (sarah) {
    poly(hair, [38, 47], [39, 30], [47, 19], [59, 14], [69, 13], [82, 17], [89, 27], [91, 43], [86, 53], [83, 46], [80, 38], [73, 31], [66, 23], [62, 28], [53, 35], [48, 40], [45, 48], [43, 62], [46, 74], [42, 85], [36, 92], [38, 82], [39, 68])
    poly(hairMid, [40, 43], [41, 33], [48, 22], [59, 17], [66, 16], [61, 23], [51, 30], [45, 37], [43, 48], [41, 55])
    poly(hairLight, [44, 34], [47, 26], [53, 22], [61, 19], [56, 24], [49, 28])
    poly(hairMid, [69, 16], [79, 19], [85, 25], [88, 38], [85, 41], [80, 32], [76, 27], [72, 23])
    poly(hairLight, [74, 19], [82, 23], [86, 31], [85, 33], [81, 27])
    poly(hairMid, [41, 65], [42, 74], [39, 84], [37, 86], [38, 77])
    poly(hair, [87, 48], [92, 46], [92, 68], [96, 81], [100, 92], [97, 96], [92, 88], [86, 82], [84, 71])
    poly(hairMid, [89, 50], [90, 64], [90, 74], [94, 84], [94, 87], [88, 78], [87, 66])
    rect('ca9e74', 87, 61, 2, 3)
    rect('f5d49e', 87, 61, 1, 1)
  } else {
    poly(hair, [38, 36], [41, 26], [47, 20], [54, 16], [67, 12], [78, 14], [86, 18], [90, 25], [92, 38], [91, 49], [85, 51], [83, 38], [79, 29], [72, 27], [64, 31], [53, 32], [48, 37], [46, 48], [43, 55], [40, 50])
    poly(hairMid, [42, 29], [48, 23], [59, 18], [68, 15], [77, 16], [82, 19], [74, 20], [66, 25], [56, 27], [49, 31], [44, 37])
    poly(hairLight, [47, 26], [55, 21], [64, 18], [71, 18], [64, 21], [57, 23], [52, 27], [46, 30])
    poly('3d4156', [78, 21], [84, 21], [87, 27], [88, 35], [85, 33], [82, 26])
    poly('1c2131', [39, 42], [44, 37], [44, 48], [43, 54], [40, 49])
  }

  const brow = sarah ? '5f3839' : '654239'
  const eyelash = sarah ? '472c31' : '503433'
  const blink = frame === 'blink-closed' || frame === 'blink-half'
  const thinking = frame === 'thinking'
  const smile = frame === 'smile'
  poly(brow, [49, 44], [53, thinking ? 40 : 42], [58, thinking ? 41 : 42], [61, 44], [58, 45], [52, 44])
  poly(brow, [68, 44], [72, 42], [77, 42], [80, 44], [79, 45], [74, 44], [68, 45])
  for (const x of [50, 69]) {
    if (blink) {
      rect(eyelash, x, 49, 8, 1)
      rect(eyelash, x + 2, 50, 5, 1)
      if (frame === 'blink-half') rect('e8c7b2', x + 2, 50, 5, 1)
    } else {
      rect(eyelash, x, 48, 9, 2)
      rect('ead2c4', x + 1, 50, 7, 3)
      const stare = x + (thinking ? 5 : 3)
      rect(sarah ? '382c39' : '454042', stare, 49, 4, 4)
      rect('201e29', stare + 1, 49, 2, 4)
      rect('f8eadd', stare + 1, 49, 1, 1)
      rect(skinDark, x + 1, 53, 6, 1)
    }
  }
  rect(skinShade, 54, 57, 3, 1)
  rect(skinShade, 73, 57, 4, 1)
  rect(sarah ? 'b66863' : 'b96b55', 59, 64, 11, 2)
  if (['mouth-open', 'mouth-round', 'mouth-wide', 'mouth-half', 'smile'].includes(frame)) {
    const wide = smile || frame === 'mouth-wide'
    const left = wide ? 56 : frame === 'mouth-round' ? 61 : 59
    const right = wide ? 74 : frame === 'mouth-round' ? 69 : 71
    const top = 65
    const bottom = frame === 'mouth-half' || smile ? 69 : 72
    poly('723f43', [left, top], [left + 3, top - (wide ? 0 : 1)], [right - 3, top - (wide ? 0 : 1)], [right, top], [right - 3, bottom], [left + 3, bottom])
    rect('e9c0af', left + 3, top, right - left - 6, 1)
    if (bottom > 69) rect('ba6a6a', left + 4, bottom - 2, Math.max(2, right - left - 8), 1)
  } else {
    rect('824a46', 59, 66, 11, 1)
    rect(skinBright, 62, 68, 6, 1)
  }
  save(`public/avatars/${character}/${frame}.png`)
}

function office(neutral) {
  const { rect, poly, save } = canvas(240, 128)
  const wall = neutral ? '313244' : '35314b'
  rect(wall, 0, 0, 240, 128)
  rect('28263c', 0, 0, 240, 7)
  rect('3d3655', 0, 7, 240, 2)
  rect('26263a', 0, 104, 240, 24)
  rect('4b4058', 0, 101, 240, 3)
  rect('514760', 0, 103, 240, 1)
  rect('242239', 0, 0, 15, 104)
  rect('302d47', 14, 0, 2, 104)
  rect('191c30', 27, 10, 80, 79)
  rect('5b506a', 29, 12, 76, 75)
  rect('77728c', 32, 15, 70, 68)
  for (let row = 0; row < 66; row++) {
    const start = [111, 111, 164]
    const end = [197, 146, 156]
    const sky = start.map((value, channel) =>
      Math.round(value + (end[channel] - value) * row / 65).toString(16).padStart(2, '0')).join('')
    rect(sky, 33, 16 + row, 68, 1)
  }
  rect('b2a1c4', 40, 29, 25, 2)
  rect('b2a1c4', 46, 27, 12, 2)
  rect('c0a8c0', 68, 40, 27, 2)
  rect('cab1c2', 73, 38, 13, 2)
  for (const [x, h, w, color] of [[33, 20, 8, '716b8d'], [41, 29, 8, '807394'], [49, 16, 4, '716b8d'], [53, 23, 12, '7b6d8e'], [65, 34, 9, '746789'], [74, 21, 7, '857390'], [81, 28, 9, '7a6b88'], [90, 17, 11, '87738d']]) {
    rect(color, x, 82 - h, w, h)
    for (let floor = 82 - h + 4; floor < 78; floor += 5) rect('ba9c9e', x + 2, floor, 2, 1)
  }
  rect('3e3951', 62, 15, 4, 69)
  rect('625571', 62, 15, 1, 69)
  rect('3e3951', 32, 52, 70, 4)
  rect('6e607e', 32, 52, 70, 1)
  rect('66566f', 24, 86, 86, 3)
  rect('241e33', 24, 89, 86, 2)

  rect('242439', 169, 14, 48, 84)
  rect('4a3e51', 171, 14, 44, 83)
  rect('302a40', 173, 18, 40, 76)
  for (const y of [41, 67, 94]) {
    rect('6a5260', 171, y, 44, 2)
    rect('231e33', 171, y + 2, 44, 2)
  }
  for (const [x, y, w, h, color] of [[177, 27, 4, 14, '8c667d'], [182, 25, 3, 16, '646baa'], [186, 29, 4, 12, 'b0827b'], [192, 24, 3, 17, '7774a0'], [201, 55, 4, 12, '98777c'], [206, 53, 5, 14, '6c7e88'], [179, 81, 15, 5, '74769a'], [182, 87, 17, 6, '9f736c']]) {
    rect(color, x, y, w, h)
    rect('bc99a3', x, y + 2, w, 1)
  }
  rect('654858', 178, 60, 13, 7)
  rect('ab7f8a', 177, 59, 15, 2)
  poly('576b68', [185, 61], [183, 56], [178, 56], [176, 51], [183, 52], [186, 57], [190, 50], [195, 48], [193, 54])
  rect('222136', 22, 98, 40, 6)
  rect('5f4b5d', 20, 97, 44, 3)
  poly('634e63', [28, 83], [48, 83], [46, 97], [30, 97])
  rect('8b6773', 27, 83, 22, 3)
  rect('4f3e53', 43, 87, 2, 9)
  rect('728480', 37, 55, 2, 31)
  poly('667a76', [38, 76], [33, 68], [28, 66], [24, 59], [34, 62], [38, 69], [42, 61], [47, 58], [53, 56], [49, 64], [43, 68])
  poly('576c6f', [39, 83], [31, 77], [25, 76], [20, 69], [31, 72], [38, 78], [44, 72], [54, 70], [48, 77])
  poly('789086', [37, 66], [33, 61], [32, 53], [34, 48], [39, 54], [40, 60])
  for (let x = 3; x < 239; x += 22) rect('29263a', x, 112, 15, 1)
  if (!neutral) {
    rect('655b76', 122, 14, 29, 27)
    rect('9b8898', 124, 16, 25, 22)
    rect('514b6b', 126, 18, 21, 18)
    poly('9b7f96', [126, 33], [132, 24], [140, 33], [144, 28], [147, 31], [147, 36], [126, 36])
    rect('c9a2a4', 140, 22, 3, 3)
  }
  save(`public/backgrounds/${neutral ? 'neutral-office' : 'office'}.png`)
}

const frames = ['idle', 'smile', 'listening', 'thinking', 'blink-half', 'blink-closed',
  'mouth-closed', 'mouth-half', 'mouth-open', 'mouth-round', 'mouth-wide']

for (const character of ['alex', 'sarah']) {
  mkdirSync(`public/avatars/${character}`, { recursive: true })
  for (const frame of frames) portrait(character, frame)
  writeFileSync(`public/avatars/${character}/manifest.json`, JSON.stringify({
    name: character === 'alex' ? 'Alex' : 'Sarah',
    placeholder: true,
    width: 128,
    height: 112,
    frames: Object.fromEntries(frames.map(frame => [frame, frame + '.png'])),
  }, null, 2) + '\n')
}
mkdirSync('public/backgrounds', { recursive: true })
office(false)
office(true)
