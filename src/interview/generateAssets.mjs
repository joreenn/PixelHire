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
  return { pixel, rect, poly, save }
}

function portrait(character, frame) {
  const { rect, poly, save } = canvas(128, 112)
  const sarah = character === 'sarah'
  const outline = sarah ? '211827' : '1a1c2a'
  const hair = sarah ? '312332' : '252738'
  const hairMid = sarah ? '493042' : '34384c'
  const hairLight = sarah ? '654653' : '484b60'
  const hairWarm = sarah ? '80564f' : '5a5261'
  const skinDark = sarah ? '9a514c' : '985343'
  const skinShade = sarah ? 'c27565' : 'bd7254'
  const skin = sarah ? 'e6a181' : 'dc9670'
  const skinLight = sarah ? 'f1b188' : 'edaa81'
  const skinBright = sarah ? 'f6c19a' : 'f5ba91'
  const skinGlow = sarah ? 'ffd0a4' : 'fbc89b'
  const skinWarm = sarah ? 'd88c72' : 'd0896d'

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
  poly('5c596c', [24, 96], [33, 92], [43, 89], [43, 90], [34, 94], [26, 98])
  poly('4b5068', [19, 105], [24, 100], [26, 100], [23, 104], [22, 109], [20, 110])
  poly('242d42', [29, 101], [35, 98], [38, 98], [35, 101], [32, 102], [30, 108], [29, 108])
  poly('30384e', [98, 99], [103, 101], [108, 107], [109, 112], [107, 112], [105, 106], [102, 103])
  poly('686278', [49, 86], [50, 89], [46, 93], [49, 97], [44, 99], [44, 98], [47, 96], [44, 93])
  poly('555369', [79, 86], [84, 92], [84, 94], [81, 97], [80, 96], [83, 93], [78, 87])
  rect('6e6779', 92, 103, 6, 1)
  rect('f8ede0', 61, 100, 2, 10)
  rect('fff4df', 53, 88, 2, 1)
  rect('bbb0ad', 60, 102, 1, 8)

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
  poly(skinWarm, [47, 56], [52, 59], [55, 63], [57, 66], [55, 69], [51, 66], [49, 62])
  poly(skinWarm, [76, 62], [81, 59], [82, 58], [81, 65], [78, 69], [75, 70], [74, 68])
  poly(skinBright, [50, 37], [54, 34], [62, 33], [61, 35], [55, 36], [52, 40], [50, 41])
  rect(skinGlow, 54, 36, 4, 1)
  poly(skinBright, [49, 56], [53, 55], [57, 55], [57, 57], [54, 59], [50, 59])
  rect(skinGlow, 51, 56, 3, 1)
  poly(skinBright, [71, 55], [76, 55], [79, 57], [78, 59], [74, 59], [72, 58])
  rect(skinGlow, 62, 55, 3, 1)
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
    poly(hairWarm, [47, 26], [53, 22], [58, 20], [57, 22], [52, 25], [50, 28], [46, 30])
    poly(hairLight, [43, 39], [48, 32], [54, 28], [58, 25], [56, 29], [50, 33], [46, 39], [43, 45])
    poly(outline, [70, 15], [75, 19], [77, 23], [75, 22], [72, 19])
    poly(hairMid, [41, 65], [42, 74], [39, 84], [37, 86], [38, 77])
    poly(hairLight, [41, 75], [41, 79], [39, 84], [37, 86], [38, 82])
    poly(hair, [87, 48], [92, 46], [92, 68], [96, 81], [100, 92], [97, 96], [92, 88], [86, 82], [84, 71])
    poly(hairMid, [89, 50], [90, 64], [90, 74], [94, 84], [94, 87], [88, 78], [87, 66])
    poly(hairLight, [89, 56], [90, 58], [90, 72], [92, 78], [92, 81], [89, 76], [88, 68])
    rect('ca9e74', 87, 61, 2, 3)
    rect('f5d49e', 87, 61, 1, 1)
  } else {
    poly(hair, [38, 36], [41, 26], [47, 20], [54, 16], [67, 12], [78, 14], [86, 18], [90, 25], [92, 38], [91, 49], [85, 51], [83, 38], [79, 29], [72, 27], [64, 31], [53, 32], [48, 37], [46, 48], [43, 55], [40, 50])
    poly(hairMid, [42, 29], [48, 23], [59, 18], [68, 15], [77, 16], [82, 19], [74, 20], [66, 25], [56, 27], [49, 31], [44, 37])
    poly(hairLight, [47, 26], [55, 21], [64, 18], [71, 18], [64, 21], [57, 23], [52, 27], [46, 30])
    poly(hairWarm, [53, 22], [64, 18], [69, 18], [64, 20], [58, 22], [53, 25], [49, 27])
    poly('3d3e50', [44, 31], [51, 28], [58, 25], [64, 24], [59, 27], [51, 30], [45, 34])
    poly(outline, [75, 19], [81, 19], [84, 23], [83, 24], [80, 22])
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
  const width = 320
  const height = 180
  const { pixel, rect, poly, save } = canvas(width, height)
  const wallColors = neutral
    ? ['142c27', '1c3930', '213f34', '294838', '31523d', '395940']
    : ['152c27', '1b3930', '264537', '2e4c39', '38563e', '465c40']
  const dither = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]

  // A soft wall wash behind the subject, painted with discrete pixel ramps.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const windowLight = Math.max(0, 1 - Math.hypot((x - 78) / 165, (y - 40) / 150))
      const lampLight = Math.max(0, 1 - Math.hypot((x - 247) / 125, (y - 80) / 113))
      const tone = 0.58 + windowLight * (neutral ? 2.55 : 3.35) + lampLight * 1.65 + ((height - y) / height) * 0.4
      const band = Math.min(wallColors.length - 1, Math.floor(tone + dither[y % 4][x % 4] / 16))
      pixel(x, y, wallColors[band])
    }
  }

  rect('182c25', 0, 0, width, 6)
  rect('4d6044', 0, 6, width, 2)
  rect('294235', 0, 8, width, 3)
  rect('1b332a', 0, 116, width, 2)
  rect('354d38', 0, 118, width, 37)
  for (let x = 9; x < width; x += 18) {
    rect('2b4333', x, 121, 1, 28)
    rect('465a42', x + 1, 121, 1, 28)
  }
  rect('506446', 0, 119, width, 2)
  rect('263b2e', 0, 148, width, 5)
  rect('25372b', 0, 153, width, 27)
  poly('314134', [30, 153], [144, 153], [120, 180], [0, 180])
  poly('3d4b35', [40, 153], [117, 153], [91, 172], [21, 172])

  // Left window looks onto layered hills and trees in late-afternoon light.
  const frameX = 18
  rect('172822', frameX - 4, 17, 104, 105)
  rect('4e5540', frameX, 17, 104, 104)
  rect('9b9870', frameX, 17, 104, 2)
  rect('697956', frameX + 3, 20, 97, 95)
  rect('293c2c', frameX + 6, 24, 91, 87)
  const skyColors = neutral
    ? ['9daa82', 'b0b28b', 'bfb990', 'cdc398', 'dcca9d', 'e0c49a']
    : ['a9af84', 'c1b98c', 'd7c297', 'e4c69b', 'e7bc8a', 'e7af7f']
  for (let index = 0; index < skyColors.length; index++) {
    rect(skyColors[index], 26, 26 + 14 * index, 87, 14)
    if (index === 0) continue
    for (let x = 27; x < 112; x += 2) {
      pixel(x, 25 + 14 * index - x % 3, skyColors[index])
    }
  }
  if (!neutral) {
    poly('ffe0aa', [44, 48], [47, 44], [54, 44], [58, 48], [58, 54], [54, 58], [47, 58], [44, 54])
    rect('fde1b2', 34, 55, 27, 2)
    rect('fad9a5', 75, 43, 28, 2)
    rect('f2d7a5', 80, 42, 14, 1)
  }
  poly('9e9e77', [26, 77], [33, 73], [38, 75], [48, 66], [53, 67], [62, 74], [75, 64], [81, 63], [88, 67], [98, 60], [104, 61], [113, 70], [113, 111], [26, 111])
  poly('858f6c', [26, 83], [37, 79], [49, 81], [59, 76], [69, 79], [80, 73], [87, 73], [102, 79], [113, 73], [113, 111], [26, 111])
  poly('566d55', [26, 93], [30, 86], [34, 91], [40, 83], [45, 92], [58, 89], [67, 94], [76, 90], [87, 91], [94, 83], [99, 89], [106, 82], [113, 87], [113, 111], [26, 111])
  for (const [x, y, w] of [[30, 87, 9], [44, 94, 8], [94, 90, 11], [106, 86, 10]]) {
    poly('47664f', [x, y + 15], [x + Math.floor(w / 2), y], [x + w, y + 15])
  }
  rect('344c36', 26, 109, 87, 4)
  rect('3a4b36', 65, 23, 5, 90)
  rect('788463', 65, 25, 1, 86)
  rect('344935', 25, 69, 88, 4)
  rect('718263', 26, 69, 86, 1)
  poly('f1d7a3', [26, 112], [113, 112], [124, 116], [16, 116])
  rect('a48f62', 16, 116, 108, 3)
  rect('344835', 16, 119, 108, 3)

  // Walnut cabinet with books, a vase and a warm shaded task light.
  rect('192d25', 218, 22, 84, 132)
  rect('4e3d28', 222, 21, 76, 133)
  rect('856447', 222, 21, 76, 3)
  rect('a47a52', 223, 22, 4, 129)
  rect('6f5037', 227, 24, 2, 126)
  rect('23382c', 229, 26, 64, 106)
  rect('293d2f', 230, 27, 58, 105)
  for (const y of [55, 85, 115]) {
    rect('645139', 229, y - 4, 64, 4)
    rect('a27a50', 227, y, 68, 2)
    rect('583e2b', 227, y + 2, 68, 3)
    rect('1b3227', 229, y + 5, 64, 2)
  }
  const books = [
    [233, 41, 4, 14, '819273', 'adac7e'], [238, 38, 4, 17, '525f50', '788773'],
    [243, 35, 6, 20, '9a7051', 'c49666'], [250, 39, 4, 16, '746e46', 'a69a64'],
    [256, 42, 4, 13, '594e3c', '9f8562'], [279, 69, 5, 16, '656e57', '8a9a7d'],
    [285, 65, 4, 20, '95684c', 'c89d69'], [249, 100, 5, 15, '827c51', 'b0a377'],
    [255, 96, 7, 19, '4d6758', '879677'], [263, 103, 4, 12, '98a882', 'c0c29a'],
    [268, 98, 6, 17, 'ac8c61', 'c4ab78'],
  ]
  for (const [x, y, w, h, color, stripe] of books) {
    rect(color, x, y, w, h)
    rect(stripe, x, y + 1, w, 2)
    rect(stripe, x + 1, y + h - 4, w - 2, 1)
    rect('28372a', x + w, y + 1, 1, h - 1)
  }
  rect('6a795b', 235, 79, 19, 3)
  rect('a69471', 236, 82, 17, 3)
  rect('c2a881', 237, 80, 13, 1)
  poly('c39568', [261, 75], [264, 74], [270, 74], [273, 77], [272, 84], [262, 84])
  poly('927256', [269, 75], [273, 77], [272, 84], [268, 84])
  rect('e3bc83', 262, 77, 2, 5)
  rect('87916a', 266, 66, 1, 9)
  poly('8c9a72', [267, 73], [260, 67], [259, 63], [263, 64], [267, 69], [272, 65], [277, 63], [274, 70])

  if (!neutral) {
    rect('7d6340', 277, 36, 2, 18)
    rect('ad8850', 274, 53, 9, 2)
    poly('d5af6b', [273, 33], [283, 33], [286, 42], [270, 42])
    poly('ebce87', [275, 33], [280, 33], [281, 40], [272, 40])
    rect('ffe5aa', 272, 42, 13, 1)
    rect('7b6544', 273, 44, 11, 1)
  }
  rect('71523a', 229, 121, 64, 27)
  rect('826043', 231, 123, 29, 22)
  rect('826043', 263, 123, 28, 22)
  rect('96734d', 232, 123, 27, 1)
  rect('96734d', 264, 123, 26, 1)
  rect('c29a66', 254, 130, 3, 1)
  rect('c29a66', 266, 130, 3, 1)

  // The foreground plant and furniture terminate at the edges to leave the center open.
  const foliage = [
    ['4e6a4b', [43, 117], [32, 109], [21, 108], [18, 101], [24, 100], [34, 104], [43, 112]],
    ['66805a', [43, 113], [45, 101], [55, 93], [65, 93], [62, 99], [55, 103], [50, 110]],
    ['486749', [45, 122], [48, 112], [57, 107], [72, 107], [73, 109], [63, 114], [55, 114]],
    ['768b60', [41, 112], [36, 103], [33, 92], [35, 86], [39, 90], [43, 102]],
    ['99a371', [37, 90], [40, 94], [41, 101], [39, 99]],
    ['84956a', [50, 103], [57, 96], [62, 95], [59, 98]],
    ['7b8e61', [44, 125], [39, 118], [33, 115], [23, 117], [26, 121], [35, 122]],
    ['5b7953', [48, 129], [50, 119], [60, 116], [67, 118], [63, 122], [57, 121]],
  ]
  poly('858e5c', [45, 141], [42, 105], [43, 105], [48, 141])
  poly('6d8357', [46, 139], [52, 106], [54, 104], [48, 139])
  for (const [color, ...points] of foliage) poly(color, ...points)
  poly('956249', [31, 135], [59, 135], [55, 156], [35, 156])
  poly('be8b60', [33, 137], [43, 137], [43, 153], [36, 153])
  poly('6f4c3b', [53, 137], [58, 137], [53, 156], [49, 156])
  rect('d1a171', 30, 133, 30, 3)
  rect('765442', 32, 136, 25, 2)
  poly('523d28', [0, 156], [58, 156], [73, 165], [0, 165])
  poly('96714d', [0, 155], [59, 155], [70, 161], [0, 161])
  rect('a67d53', 0, 161, 71, 2)
  rect('5e472f', 0, 164, 70, 7)
  rect('3a3629', 62, 168, 5, 12)

  poly('3b3328', [251, 161], [320, 152], [320, 180], [243, 180])
  poly('765539', [247, 162], [320, 154], [320, 171], [238, 171])
  poly('a47a51', [254, 162], [320, 155], [320, 163], [245, 168])
  rect('524231', 242, 171, 78, 4)

  save('public/backgrounds/' + (neutral ? 'neutral-office' : 'office') + '.png')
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
