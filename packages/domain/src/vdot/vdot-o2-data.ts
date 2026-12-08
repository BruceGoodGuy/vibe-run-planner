/**
 * Điểm đối chiếu độc lập cho bảng VDOT và pace tập (T12). KHÔNG phải số app tính ra.
 *
 * Nguồn: máy tính VDOT O2 (https://vdoto2.com/calculator), máy tính chính thức của Daniels.
 * 31 thành tích MẪU (không phải thành tích của ai), chọn để phủ dải VDOT 28,5–81,5; Penn nhập
 * tay vào trang (đơn vị km) và chép lại kết quả, truy cập ngày 2026-12-07.
 * Thời gian và pace tính bằng giây (pace là giây/km). Chỉ test và script sinh bảng pace được import file này.
 */
export interface VdotO2Point {
  readonly distanceM: number;
  readonly timeS: number;
  /** VDOT trang hiển thị (1 chữ số thập phân). */
  readonly vdot: number;
  /** Thời gian tương đương: 3K, 5K, 10K, 15K, HM, M. */
  readonly equivalentS: readonly [number, number, number, number, number, number];
  /** Pace tập (giây/km): E chậm, E nhanh, M, T, I, R. */
  readonly paceS: readonly [number, number, number, number, number, number];
}

export const VDOT_O2_POINTS: readonly VdotO2Point[] = [
  {
    distanceM: 3000,
    timeS: 1020,
    vdot: 32.0,
    equivalentS: [1020, 1747, 3630, 5593, 8036, 16510],
    paceS: [453, 413, 391, 355, 319, 304],
  },
  {
    distanceM: 3000,
    timeS: 780,
    vdot: 43.7,
    equivalentS: [780, 1343, 2786, 4290, 6177, 12820],
    paceS: [376, 342, 304, 285, 262, 247],
  },
  {
    distanceM: 3000,
    timeS: 540,
    vdot: 66.3,
    equivalentS: [540, 938, 1947, 2988, 4298, 8998],
    paceS: [270, 245, 213, 203, 187, 172],
  },
  {
    distanceM: 3000,
    timeS: 450,
    vdot: 81.5,
    equivalentS: [450, 785, 1634, 2504, 3595, 7533],
    paceS: [228, 207, 179, 172, 158, 143],
  },
  {
    distanceM: 5000,
    timeS: 1800,
    vdot: 30.8,
    equivalentS: [1052, 1800, 3742, 5764, 8280, 16990],
    paceS: [461, 420, 403, 363, 324, 309],
  },
  {
    distanceM: 5000,
    timeS: 1500,
    vdot: 38.3,
    equivalentS: [875, 1500, 3116, 4800, 6908, 14277],
    paceS: [415, 377, 338, 316, 290, 275],
  },
  {
    distanceM: 5000,
    timeS: 1200,
    vdot: 49.8,
    equivalentS: [696, 1200, 2489, 3829, 5513, 11483],
    paceS: [339, 308, 272, 256, 236, 221],
  },
  {
    distanceM: 5000,
    timeS: 1020,
    vdot: 60.2,
    equivalentS: [588, 1020, 2115, 3248, 4675, 9775],
    paceS: [292, 265, 232, 220, 202, 187],
  },
  {
    distanceM: 5000,
    timeS: 840,
    vdot: 75.4,
    equivalentS: [482, 840, 1746, 2675, 3844, 8055],
    paceS: [243, 220, 191, 183, 168, 153],
  },
  {
    distanceM: 10000,
    timeS: 3600,
    vdot: 32.3,
    equivalentS: [1012, 1732, 3600, 5547, 7971, 16382],
    paceS: [451, 411, 388, 353, 317, 302],
  },
  {
    distanceM: 10000,
    timeS: 3000,
    vdot: 40.0,
    equivalentS: [842, 1447, 3000, 4625, 6657, 13779],
    paceS: [403, 367, 327, 306, 282, 267],
  },
  {
    distanceM: 10000,
    timeS: 2400,
    vdot: 51.9,
    equivalentS: [670, 1158, 2400, 3692, 5316, 11083],
    paceS: [328, 298, 263, 248, 228, 213],
  },
  {
    distanceM: 10000,
    timeS: 1980,
    vdot: 65.1,
    equivalentS: [549, 953, 1980, 3036, 4368, 9142],
    paceS: [274, 248, 217, 206, 190, 175],
  },
  {
    distanceM: 15000,
    timeS: 4800,
    vdot: 38.3,
    equivalentS: [875, 1502, 3118, 4800, 6913, 14287],
    paceS: [415, 378, 339, 316, 290, 275],
  },
  {
    distanceM: 15000,
    timeS: 3000,
    vdot: 66.0,
    equivalentS: [542, 941, 1954, 3000, 4312, 9027],
    paceS: [271, 245, 214, 204, 187, 172],
  },
  {
    distanceM: 21097.5,
    timeS: 8100,
    vdot: 31.7,
    equivalentS: [1028, 1759, 3656, 5633, 8100, 16623],
    paceS: [455, 415, 394, 357, 320, 305],
  },
  {
    distanceM: 21097.5,
    timeS: 6300,
    vdot: 42.6,
    equivalentS: [797, 1371, 2844, 4380, 6300, 13076],
    paceS: [383, 349, 310, 291, 267, 252],
  },
  {
    distanceM: 21097.5,
    timeS: 5100,
    vdot: 54.5,
    equivalentS: [643, 1112, 2305, 3543, 5100, 10648],
    paceS: [316, 287, 252, 238, 219, 204],
  },
  {
    distanceM: 21097.5,
    timeS: 3900,
    vdot: 74.2,
    equivalentS: [489, 851, 1769, 2711, 3900, 8163],
    paceS: [246, 223, 193, 185, 170, 155],
  },
  {
    distanceM: 42195,
    timeS: 16200,
    vdot: 32.8,
    equivalentS: [999, 1710, 3554, 5476, 7870, 16200],
    paceS: [447, 408, 384, 349, 315, 300],
  },
  {
    distanceM: 42195,
    timeS: 12600,
    vdot: 44.6,
    equivalentS: [767, 1321, 2739, 4217, 6071, 12600],
    paceS: [371, 337, 299, 280, 258, 243],
  },
  {
    distanceM: 42195,
    timeS: 9900,
    vdot: 59.3,
    equivalentS: [596, 1033, 2142, 3290, 4736, 9900],
    paceS: [295, 268, 235, 222, 204, 189],
  },
  {
    distanceM: 42195,
    timeS: 7800,
    vdot: 78.4,
    equivalentS: [466, 812, 1689, 2588, 3718, 7800],
    paceS: [236, 213, 185, 177, 163, 148],
  },
  {
    distanceM: 5000,
    timeS: 1920,
    vdot: 28.5,
    equivalentS: [1122, 1920, 3990, 6146, 8820, 18052],
    paceS: [477, 435, 428, 381, 337, 322],
  },
  {
    distanceM: 5000,
    timeS: 1860,
    vdot: 29.6,
    equivalentS: [1087, 1860, 3866, 5956, 8551, 17523],
    paceS: [469, 428, 415, 372, 331, 316],
  },
  {
    distanceM: 5000,
    timeS: 1740,
    vdot: 32.1,
    equivalentS: [1017, 1740, 3617, 5573, 8008, 16454],
    paceS: [452, 412, 390, 354, 318, 303],
  },
  {
    distanceM: 5000,
    timeS: 1680,
    vdot: 33.5,
    equivalentS: [981, 1680, 3492, 5380, 7734, 15915],
    paceS: [443, 404, 377, 345, 311, 296],
  },
  {
    distanceM: 5000,
    timeS: 1620,
    vdot: 35.0,
    equivalentS: [946, 1620, 3367, 5187, 7460, 15372],
    paceS: [434, 395, 364, 335, 304, 289],
  },
  {
    distanceM: 5000,
    timeS: 1590,
    vdot: 35.7,
    equivalentS: [928, 1590, 3304, 5091, 7322, 15100],
    paceS: [429, 391, 358, 330, 301, 286],
  },
  {
    distanceM: 5000,
    timeS: 1560,
    vdot: 36.6,
    equivalentS: [910, 1560, 3241, 4994, 7184, 14827],
    paceS: [424, 387, 351, 326, 297, 282],
  },
  {
    distanceM: 5000,
    timeS: 1530,
    vdot: 37.4,
    equivalentS: [893, 1530, 3179, 4897, 7046, 14552],
    paceS: [420, 382, 345, 321, 294, 279],
  },
];
