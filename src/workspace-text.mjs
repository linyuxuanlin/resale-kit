// Workspace language is independent of the selected listing preview.
export const english = document.documentElement.lang === 'en';
export const t = (zh, en) => (english ? en : zh);

const hints = {
  sealed: [
    '仅在原始封条完整、未拆未用且已核实时选择；不要用封条推断内部状态。',
    'Check the original seal and verify the item is unused. The seal cannot prove internal condition.',
  ],
  like_new: [
    '检查外观几乎无使用痕迹；已知划痕或失败测试仍须披露。',
    'Look for even faint wear. Disclose scratches and failed tests.',
  ],
  used_good: [
    '看得到正常轻微使用痕迹；另外检查并记录实际功能。',
    'Describe light wear and check functions separately.',
  ],
  used_fair: [
    '存在明显划痕、磨损或其他使用痕迹，保留实物特写。',
    'Photograph noticeable wear, scratches and dents.',
  ],
  faulty: [
    '存在已知功能故障、损坏或缺件，逐项注明，不隐瞒。',
    'List every known fault, damaged part and missing item.',
  ],
  unknown: [
    '根据实物观察选择成色，未核实就保留未知。',
    'Check the item in person. Leave this unconfirmed if unsure.',
  ],
};
export const conditionHint = (id) => t(...hints[id]);

const errors = new Map([
  ['Unknown currency', ['请选择支持的货币。', 'Select a supported currency.']],
  ['Select a supported category', ['请选择商品类别。', 'Choose a category.']],
  ['Select a supported condition', ['请检查商品成色。', 'Check the item condition.']],
  ['Invalid defect assessment', ['请选择有效的外观检查结果。', 'Check the inspection result.']],
  [
    'At least one confirmed defect is required',
    ['请添加并确认至少一条具体瑕疵。', 'Add and confirm at least one visible defect.'],
  ],
  [
    'Reporting no visible defects requires confirmed inspection and no reported defects',
    [
      '请核实所有瑕疵并确认外观检查结果。',
      'Resolve any reported defects and confirm the inspection result.',
    ],
  ],
  ['Confirmed defect needs a description', ['请填写可见的具体瑕疵说明。', 'Enter a visible description for the confirmed defect.']],
  [
    'Function test needs a name',
    ['请填写可识别的功能测试名称。', 'Enter a name for the function test.'],
  ],
  [
    'Price allows at most two decimal places',
    ['该货币的金额最多保留两位小数。', 'Use at most two decimal places for this currency.'],
  ],
  [
    'Price must be a whole currency unit',
    ['该货币的金额须为整数。', 'Use a whole number for this currency.'],
  ],
  [
    'Invalid photo file',
    [
      '请选择不超过 25 MB 的 JPEG、PNG 或 WebP 图片。',
      'Choose a nonempty JPEG, PNG or WebP file up to 25 MB.',
    ],
  ],
  [
    'Invalid photo signature',
    [
      '无法读取图片，请检查文件内容是否与声明的格式一致。',
      'Cannot read this image. Check that its contents match the declared format.',
    ],
  ],
  [
    'Price must be a positive finite number',
    [
      '请检查标价和可比记录，金额须大于 0 且不超过 10 亿。',
      'Check the asking price and comparisons. Each amount must be above 0 and at most 1,000,000,000.',
    ],
  ],
  [
    'Use a valid YYYY-MM-DD date',
    ['请选择有效的价格记录日期。', 'Choose a valid date for each comparison.'],
  ],
  [
    'Each observed market price needs a source label',
    ['请填写每条可比价格的来源。', 'Enter a source for each comparison.'],
  ],
  [
    'Crop requires explicit confirmation that defects and included objects remain visible.',
    [
      '请确认裁切后瑕疵及随附物品仍可见。',
      'Confirm that all defects and included items remain visible in the crop.',
    ],
  ],
  [
    'Crop must lie inside the rotated image.',
    [
      '请使用整数像素，裁切范围须在旋转后的图片内。',
      'Use whole pixels within the rotated image. Check the offsets, width and height.',
    ],
  ],
  [
    'Crop must retain at least 60% of pixels; use original full photo for detail images.',
    [
      '裁切后须保留至少 60% 的像素。',
      'Keep at least 60% of the pixels. Use a separate photo for close-ups.',
    ],
  ],
  [
    'Canvas unsupported',
    [
      '当前浏览器无法处理图片。',
      'This browser cannot prepare the photo. Try a browser with Canvas support.',
    ],
  ],
]);
export function errorMessage(error, photo = false) {
  const pair = errors.get(error.message);
  if (pair) return t(...pair);
  if (error.message.includes('at most 50 entries'))
    return t(
      '每组最多 50 条记录，请移除多余记录。',
      'Keep each group to 50 entries or fewer. Remove an extra row.',
    );
  return photo
    ? t(
        '无法生成副本，请检查图片或改用较小的文件。',
        'Could not prepare a copy. Check the image or try a smaller file.',
      )
    : t('请检查输入内容。', 'Check the values in Item facts.');
}

export function photoSummary({ adjustments: a, output, disclosure, synthetic }) {
  if (english) return [output.width + ' × ' + output.height, ...disclosure].join(' · ');
  return [
    output.width + ' × ' + output.height,
    synthetic && '合成演示图，已在调整后添加醒目标识',
    '已移除嵌入元数据，原图单独保留',
    a.rotate && '旋转 ' + a.rotate + '°',
    a.crop && '已裁切，已确认瑕疵和随附物品可见',
    a.brightness !== 1 && '全局亮度 ×' + a.brightness,
    output.format.toUpperCase(),
  ]
    .filter(Boolean)
    .join(' · ');
}
