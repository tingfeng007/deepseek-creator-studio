import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { nativeLayout, inferVisualRole, resolveDesignPalette, resolveWeChatFigurePalette, resolveWeChatPageRatio, aspectDimensions, parseMarkedText, parseChartSeries, parseTimelineItems, parseMultiStats, parseDonutSeries, parseFlowSteps, parseQuoteCard, sanitizeSceneSvg } from './visual.js';

const W = 1242, H = 1656, L = 78, R = W - L, WIDTH = R - L, BOTTOM = 1480;

const THEMES = {
  'apple-bento': {
    id: 'apple-bento', dark: false, ornament: 'apple',
    ivory: '#1D1D1F', paper: '#515154', gold: '#0071E3',
    accentStops: [[0, '#2997FF'], [.55, '#0071E3'], [1, '#005BB5']],
    flourishStops: [[0, '#0071E3'], [1, '#2997FF']],
    ruleStops: [[0, '#0071E3'], [.3, '#D2D2D7'], [1, '#D2D2D700']],
    bgStops: [[0, '#FBFBFD'], [.5, '#F5F5F7'], [1, '#EFEFF2']],
    shadowHot: '#00000014',
    glassHotFill: [[0, '#FFFFFF'], [1, '#F5F9FF']],
    glassColdFill: [[0, '#FFFFFF'], [1, '#FFFFFF']],
    glassHotStroke: [[0, '#0071E366'], [1, '#0071E333']],
    glassColdStroke: [[0, '#E2E2E7'], [1, '#E2E2E7']],
    divider: '#D2D2D7', mutedMark: '#86868B',
    bannerStops: [[0, '#E8F1FC'], [1, '#F5F5F700']],
  },
  'apple-keynote': {
    id: 'apple-keynote', dark: true, ornament: 'apple',
    ivory: '#F5F5F7', paper: '#A1A1A6', gold: '#2997FF',
    accentStops: [[0, '#64B5FF'], [.55, '#2997FF'], [1, '#0071E3']],
    flourishStops: [[0, '#2997FF'], [1, '#64B5FF']],
    ruleStops: [[0, '#2997FF'], [.3, '#38383A'], [1, '#38383A00']],
    bgStops: [[0, '#0A0A0D'], [.5, '#000000'], [1, '#08080B']],
    shadowHot: '#00000000',
    glassHotFill: [[0, '#1D1D22'], [1, '#16161B']],
    glassColdFill: [[0, '#161618'], [1, '#141416']],
    glassHotStroke: [[0, '#2997FF88'], [1, '#2997FF44']],
    glassColdStroke: [[0, '#FFFFFF1F'], [1, '#FFFFFF12']],
    divider: '#38383A', mutedMark: '#86868B',
    bannerStops: [[0, '#0B2340'], [1, '#00000000']],
  },
  'obsidian-gold': {
    id: 'obsidian-gold', dark: true, ornament: 'orbital',
    ivory: '#F8F0E0', paper: '#EDE2D1', gold: '#FFAD60',
    accentStops: [[0, '#FFD194'], [.56, '#FFB165'], [1, '#F08639']],
    flourishStops: [[0, '#D56C2E'], [.3, '#FFB265'], [1, '#DE8247']],
    ruleStops: [[0, '#FFAE66'], [.25, '#A76A3D'], [1, '#563C2B44']],
    bgStops: [[0, '#292520'], [.24, '#101112'], [.57, '#171514'], [1, '#292321']],
    discTop: [[0, '#34302B'], [.25, '#22201D'], [1, '#151515']],
    discSide: [[0, '#523524'], [.2, '#241C17'], [.67, '#141313'], [1, '#17151400']],
    rimSide: [[0, '#FFE1A9'], [.17, '#DA9157'], [.50, '#79452248'], [1, '#38251700']],
    glowFoot: [[0, '#A36B3D4D'], [.43, '#693C2D28'], [1, '#4A302000']],
    discFoot: [[0, '#684830'], [.17, '#3D301F'], [.5, '#201C19'], [1, '#111213']],
    rimFoot: [[0, '#84634600'], [.29, '#DD945C88'], [.60, '#FFDBA7'], [1, '#A66D4E']],
    shadowHot: '#FF953F',
    glassHotFill: [[0, '#B46C3759'], [.18, '#35271EF5'], [.62, '#171615F5'], [1, '#49301FD9']],
    glassColdFill: [[0, '#685A4A72'], [.19, '#332C26E8'], [.57, '#1C1B1AF5'], [1, '#171615F5']],
    glassHotStroke: [[0, '#FFE1AB'], [.16, '#C78D54'], [.45, '#885637'], [.74, '#C18E62'], [1, '#FFD9A3']],
    glassColdStroke: [[0, '#B69A78'], [.23, '#756350'], [.63, '#514237'], [1, '#927455']],
    divider: '#96674470', mutedMark: '#CF9F73',
    bannerStops: [[0, '#AA5C2C'], [.14, '#84512F'], [.72, '#4A2E21'], [1, '#241D1711']],
  },
  'kinfolk-linen': {
    id: 'kinfolk-linen', dark: false, ornament: 'frame',
    ivory: '#1E1916', paper: '#362E28', gold: '#C85A32',
    accentStops: [[0, '#DF683C'], [.55, '#C85A32'], [1, '#9E3E1C']],
    flourishStops: [[0, '#C85A32'], [.4, '#E07A52'], [1, '#B84D27']],
    ruleStops: [[0, '#C85A32'], [.35, '#B89B7E'], [1, '#C9B8A333']],
    bgStops: [[0, '#FAF6EE'], [.45, '#F4EDE0'], [1, '#EAE0CE']],
    shadowHot: '#C85A3244',
    glassHotFill: [[0, '#FFFFFFF7'], [.5, '#FFFDF9F2'], [1, '#FAF3E8F0']],
    glassColdFill: [[0, '#FFFDF9E6'], [.6, '#F8F2E7E0'], [1, '#F2E9DBE0']],
    glassHotStroke: [[0, '#C85A32'], [.35, '#D48C6A'], [.7, '#C5AE94'], [1, '#C85A32']],
    glassColdStroke: [[0, '#C9B7A2'], [.5, '#B8A48E'], [1, '#D1C0AC']],
    divider: '#B8A38C66', mutedMark: '#8C6248',
    bannerStops: [[0, '#EFE4D2'], [.5, '#E7D8C3'], [1, '#EFE4D200']],
  },
  'swiss-grid': {
    id: 'swiss-grid', dark: false, ornament: 'swiss',
    ivory: '#0F1319', paper: '#242C38', gold: '#E63946',
    accentStops: [[0, '#FF4757'], [.5, '#E63946'], [1, '#B8202C']],
    flourishStops: [[0, '#E63946'], [.5, '#FF5A67'], [1, '#C82330']],
    ruleStops: [[0, '#E63946'], [.3, '#8F9BB0'], [1, '#C0C9D833']],
    bgStops: [[0, '#F7F8FA'], [.5, '#F0F3F7'], [1, '#E6EBF2']],
    shadowHot: '#E6394638',
    glassHotFill: [[0, '#FFFFFFFA'], [.6, '#F9FAFCF7'], [1, '#F2F5F9F5']],
    glassColdFill: [[0, '#FFFFFFE8'], [.6, '#F6F8FBE6'], [1, '#EDF1F7E6']],
    glassHotStroke: [[0, '#E63946'], [.3, '#1E2530'], [.7, '#8E9BAE'], [1, '#E63946']],
    glassColdStroke: [[0, '#B8C2D1'], [.5, '#9AA6B8'], [1, '#C5CEDC']],
    divider: '#9AA6B866', mutedMark: '#475569',
    bannerStops: [[0, '#E4E9F2'], [.6, '#D8E0EC'], [1, '#E4E9F200']],
  },
  'celadon-ink': {
    id: 'celadon-ink', dark: false, ornament: 'seal',
    ivory: '#152420', paper: '#283C36', gold: '#B84A39',
    accentStops: [[0, '#D15B47'], [.55, '#B84A39'], [1, '#8F3224']],
    flourishStops: [[0, '#B84A39'], [.45, '#3B6E5C'], [1, '#B84A39']],
    ruleStops: [[0, '#B84A39'], [.32, '#6E8F82'], [1, '#9AB5AA33']],
    bgStops: [[0, '#F3F7F4'], [.5, '#E8F0EC'], [1, '#DAE6E0']],
    shadowHot: '#B84A3938',
    glassHotFill: [[0, '#FCFDFCFA'], [.5, '#F6FAF7F4'], [1, '#ECF3EEF2']],
    glassColdFill: [[0, '#F9FCF9E8'], [.6, '#F0F6F2E6'], [1, '#E5EFEAE6']],
    glassHotStroke: [[0, '#B84A39'], [.3, '#5E8476'], [.7, '#88A69A'], [1, '#B84A39']],
    glassColdStroke: [[0, '#A3BBAE'], [.5, '#89A497'], [1, '#B2C7BC']],
    divider: '#85A09466', mutedMark: '#3B6E5C',
    bannerStops: [[0, '#DCE8E2'], [.6, '#CFE0D8'], [1, '#DCE8E200']],
  },
  'cobalt-neon': {
    id: 'cobalt-neon', dark: true, ornament: 'orbital',
    ivory: '#F0F6FF', paper: '#D6E4F8', gold: '#38BDF8',
    accentStops: [[0, '#BAE6FD'], [.52, '#38BDF8'], [1, '#0284C7']],
    flourishStops: [[0, '#0284C7'], [.4, '#38BDF8'], [1, '#818CF8']],
    ruleStops: [[0, '#38BDF8'], [.3, '#3B82F6'], [1, '#1E3A8A44']],
    bgStops: [[0, '#10192E'], [.25, '#0B101D'], [.6, '#0E1628'], [1, '#15223D']],
    discTop: [[0, '#1E2D4A'], [.3, '#152036'], [1, '#0D1322']],
    discSide: [[0, '#164E63'], [.24, '#112238'], [.7, '#0D1424'], [1, '#0B101D00']],
    rimSide: [[0, '#E0F2FE'], [.2, '#38BDF8'], [.55, '#1D4ED848'], [1, '#0B101D00']],
    glowFoot: [[0, '#0284C74D'], [.45, '#1D4ED828'], [1, '#0B101D00']],
    discFoot: [[0, '#1E3A5F'], [.2, '#152742'], [.55, '#0F1A2C'], [1, '#0A0F1A']],
    rimFoot: [[0, '#1E3A8A00'], [.3, '#38BDF888'], [.62, '#BAE6FD'], [1, '#0284C7']],
    shadowHot: '#38BDF8',
    glassHotFill: [[0, '#0284C755'], [.2, '#16243DF2'], [.65, '#0F1829F5'], [1, '#172B4AD9']],
    glassColdFill: [[0, '#33486866'], [.22, '#182338EB'], [.6, '#101827F5'], [1, '#0D1422F5']],
    glassHotStroke: [[0, '#E0F2FE'], [.18, '#38BDF8'], [.5, '#2563EB'], [.78, '#38BDF8'], [1, '#BAE6FD']],
    glassColdStroke: [[0, '#6482AD'], [.25, '#435B7D'], [.65, '#2C3E59'], [1, '#526D94']],
    divider: '#38BDF84D', mutedMark: '#60A5FA',
    bannerStops: [[0, '#0369A1'], [.2, '#1D4ED8'], [.75, '#172554'], [1, '#0F172A11']],
  },
  'bordeaux-velvet': {
    id: 'bordeaux-velvet', dark: true, ornament: 'orbital',
    ivory: '#FBF0EB', paper: '#EDDCD4', gold: '#E8998D',
    accentStops: [[0, '#FFE0D6'], [.54, '#F0A89C'], [1, '#D47A6C']],
    flourishStops: [[0, '#C86D61'], [.35, '#F2AFA3'], [1, '#D17B6F']],
    ruleStops: [[0, '#F0A89C'], [.28, '#9E5850'], [1, '#4D262B44']],
    bgStops: [[0, '#2B151D'], [.25, '#170B10'], [.58, '#1E0F15'], [1, '#2D161F']],
    discTop: [[0, '#3D222B'], [.28, '#28161C'], [1, '#170D11']],
    discSide: [[0, '#592834'], [.22, '#2B151B'], [.68, '#170C10'], [1, '#170B1000']],
    rimSide: [[0, '#FFE4DC'], [.18, '#E8998D'], [.52, '#7D394248'], [1, '#2B151D00']],
    glowFoot: [[0, '#A8555C4D'], [.45, '#6B2D3728'], [1, '#2B151D00']],
    discFoot: [[0, '#66333C'], [.18, '#3D1E25'], [.52, '#241217'], [1, '#140A0D']],
    rimFoot: [[0, '#7D434A00'], [.3, '#E8998D88'], [.62, '#FFE2D9'], [1, '#B56960']],
    shadowHot: '#E8998D',
    glassHotFill: [[0, '#A8565C59'], [.18, '#381C24F5'], [.62, '#1C0E13F5'], [1, '#47212AD9']],
    glassColdFill: [[0, '#6E4A5270'], [.2, '#331D23EB'], [.58, '#1F1216F5'], [1, '#180D11F5']],
    glassHotStroke: [[0, '#FFE4DC'], [.18, '#E8998D'], [.48, '#8F4C52'], [.76, '#D1887E'], [1, '#FFDAD0']],
    glassColdStroke: [[0, '#B5898E'], [.25, '#78565B'], [.64, '#52383C'], [1, '#946B70']],
    divider: '#A86B706B', mutedMark: '#D99B92',
    bannerStops: [[0, '#9E4B52'], [.18, '#7A3840'], [.72, '#451E25'], [1, '#24101511']],
  },
  'matcha-studio': {
    id: 'matcha-studio', dark: false, ornament: 'botanical',
    ivory: '#19271E', paper: '#2D4034', gold: '#4D7C4F',
    accentStops: [[0, '#5E9460'], [.55, '#4D7C4F'], [1, '#345937']],
    flourishStops: [[0, '#4D7C4F'], [.45, '#7DA87E'], [1, '#3B643D']],
    ruleStops: [[0, '#4D7C4F'], [.34, '#8FA893'], [1, '#C2D1C233']],
    bgStops: [[0, '#F7F9F2'], [.48, '#EFF4E7'], [1, '#E3ECDA']],
    shadowHot: '#4D7C4F38',
    glassHotFill: [[0, '#FFFFFFFA'], [.55, '#FAFDF6F4'], [1, '#F1F7EAF2']],
    glassColdFill: [[0, '#FCFDF9E8'], [.6, '#F4F8EEE6'], [1, '#EAF2E2E6']],
    glassHotStroke: [[0, '#4D7C4F'], [.35, '#7FA682'], [.72, '#B3C6B4'], [1, '#4D7C4F']],
    glassColdStroke: [[0, '#B8C9B8'], [.5, '#9DB59E'], [1, '#C6D4C5']],
    divider: '#8EA89066', mutedMark: '#527855',
    bannerStops: [[0, '#DFEAD7'], [.58, '#D2E2C7'], [1, '#DFEAD700']],
  },
  'klein-gallery': {
    id: 'klein-gallery', dark: false, ornament: 'klein',
    ivory: '#0F172A', paper: '#1E293B', gold: '#1D4ED8',
    accentStops: [[0, '#2563EB'], [.5, '#1D4ED8'], [1, '#1E40AF']],
    flourishStops: [[0, '#1D4ED8'], [.5, '#3B82F6'], [1, '#1E3A8A']],
    ruleStops: [[0, '#1D4ED8'], [.3, '#64748B'], [1, '#CBD5E133']],
    bgStops: [[0, '#FFFFFF'], [.52, '#F8FAFC'], [1, '#EFF4FB']],
    shadowHot: '#1D4ED830',
    glassHotFill: [[0, '#FFFFFFFC'], [.6, '#F8FBFFF8'], [1, '#EFF6FFF5']],
    glassColdFill: [[0, '#FFFFFFEC'], [.6, '#F8FAFCED'], [1, '#F1F5F9EA']],
    glassHotStroke: [[0, '#1D4ED8'], [.32, '#0F172A'], [.72, '#94A3B8'], [1, '#1D4ED8']],
    glassColdStroke: [[0, '#CBD5E1'], [.5, '#94A3B8'], [1, '#CBD5E1']],
    divider: '#94A3B866', mutedMark: '#334155',
    bannerStops: [[0, '#DBEAFE'], [.58, '#BFDBFE'], [1, '#DBEAFE00']],
  },
  'monocle-olive': {
    id: 'monocle-olive', dark: true, ornament: 'frame',
    ivory: '#F5EFE2', paper: '#DFD8C8', gold: '#D8AE5E',
    accentStops: [[0, '#F0CF89'], [.52, '#D8AE5E'], [1, '#B38739']],
    flourishStops: [[0, '#A57B32'], [.4, '#E5BE72'], [1, '#B88D40']],
    ruleStops: [[0, '#D8AE5E'], [.3, '#6A7A6B'], [1, '#2D3C3344']],
    bgStops: [[0, '#1E2A23'], [.28, '#141D18'], [.64, '#17221C'], [1, '#223028']],
    discTop: [[0, '#27382E'], [.3, '#1C2922'], [1, '#121B16']],
    discSide: [[0, '#3C4A36'], [.25, '#1D2921'], [.7, '#131C17'], [1, '#141D1800']],
    rimSide: [[0, '#F6DDA2'], [.2, '#C89E4F'], [.55, '#5E4B2748'], [1, '#141D1800']],
    glowFoot: [[0, '#8A70394D'], [.45, '#4A3F2428'], [1, '#141D1800']],
    discFoot: [[0, '#4F4429'], [.2, '#2F3323'], [.55, '#1B241E'], [1, '#111914']],
    rimFoot: [[0, '#6B5A3400'], [.3, '#D8AE5E88'], [.62, '#F5DDA4'], [1, '#A8823B']],
    shadowHot: '#D8AE5E',
    glassHotFill: [[0, '#96763A4D'], [.2, '#222F27F2'], [.65, '#16201AF5'], [1, '#2D3A30D9']],
    glassColdFill: [[0, '#485A4D66'], [.22, '#1E2A23EB'], [.6, '#151E19F5'], [1, '#121A15F5']],
    glassHotStroke: [[0, '#F6DFA8'], [.2, '#D8AE5E'], [.52, '#6E7F70'], [.8, '#C89F52'], [1, '#F2D593']],
    glassColdStroke: [[0, '#788B7D'], [.3, '#4F6155'], [.68, '#344239'], [1, '#617467']],
    divider: '#8EA3925C', mutedMark: '#B8C4B4',
    bannerStops: [[0, '#6E5A2E'], [.2, '#3D4B3B'], [.72, '#212E26'], [1, '#141D1811']],
  },
  'kyoto-washi': {
    id: 'kyoto-washi', dark: false, ornament: 'seal',
    ivory: '#1F1B18', paper: '#38322E', gold: '#2D4A63',
    accentStops: [[0, '#3D6282'], [.55, '#2D4A63'], [1, '#1D3347']],
    flourishStops: [[0, '#2D4A63'], [.45, '#597C99'], [1, '#233B50']],
    ruleStops: [[0, '#2D4A63'], [.32, '#8F9AA3'], [1, '#C9C0B333']],
    bgStops: [[0, '#F9F5EC'], [.5, '#F4EDE1'], [1, '#EAE0D0']],
    shadowHot: '#2D4A6336',
    glassHotFill: [[0, '#FFFEFAFC'], [.55, '#FCF8F0F4'], [1, '#F5EFE3F2']],
    glassColdFill: [[0, '#FDFBF5EC'], [.6, '#F7F1E6E6'], [1, '#EFE7D9E6']],
    glassHotStroke: [[0, '#2D4A63'], [.34, '#6A8399'], [.72, '#B6AA99'], [1, '#2D4A63']],
    glassColdStroke: [[0, '#C5B9A8'], [.5, '#ACA08F'], [1, '#CFC4B4']],
    divider: '#9E938466', mutedMark: '#506475',
    bannerStops: [[0, '#E3E9EE'], [.6, '#D5DFE7'], [1, '#E3E9EE00']],
  },
  'ft-salmon': {
    id: 'ft-salmon', dark: false, ornament: 'swiss',
    ivory: '#1E1613', paper: '#3A2E29', gold: '#9E2A2B',
    accentStops: [[0, '#B93536'], [.55, '#9E2A2B'], [1, '#781D1E']],
    flourishStops: [[0, '#9E2A2B'], [.48, '#C24647'], [1, '#822021']],
    ruleStops: [[0, '#9E2A2B'], [.32, '#B89B8B'], [1, '#D6C0B033']],
    bgStops: [[0, '#FDF4EA'], [.5, '#FAECE0'], [1, '#F3DFCE']],
    shadowHot: '#9E2A2B36',
    glassHotFill: [[0, '#FFFDF9FA'], [.55, '#FFF8F0F4'], [1, '#FBEFE2F2']],
    glassColdFill: [[0, '#FFFBF5EA'], [.6, '#FAF0E5E8'], [1, '#F5E6D6E8']],
    glassHotStroke: [[0, '#9E2A2B'], [.34, '#C97B7C'], [.72, '#C8AFA0'], [1, '#9E2A2B']],
    glassColdStroke: [[0, '#D2B9A8'], [.5, '#BA9E8C'], [1, '#DBC5B6']],
    divider: '#B3968466', mutedMark: '#7A5448',
    bannerStops: [[0, '#F3DFCF'], [.6, '#EAD1BD'], [1, '#F3DFCF00']],
  },
  'ivory-champagne': {
    id: 'ivory-champagne', dark: false, ornament: 'frame',
    ivory: '#241E19', paper: '#423830', gold: '#B08949',
    accentStops: [[0, '#C9A05B'], [.55, '#B08949'], [1, '#8A6730']],
    flourishStops: [[0, '#B08949'], [.45, '#D4B06E'], [1, '#967238']],
    ruleStops: [[0, '#B08949'], [.34, '#C5B49A'], [1, '#DCD1BF33']],
    bgStops: [[0, '#FDFBF7'], [.5, '#F9F5EE'], [1, '#F1EAE0']],
    shadowHot: '#B0894934',
    glassHotFill: [[0, '#FFFFFFFC'], [.55, '#FDFBF7F6'], [1, '#F7F2E8F4']],
    glassColdFill: [[0, '#FFFFFDEC'], [.6, '#FAF6EFEA'], [1, '#F3EDE3EA']],
    glassHotStroke: [[0, '#B08949'], [.35, '#D4BA8B'], [.72, '#CEC0AB'], [1, '#B08949']],
    glassColdStroke: [[0, '#D6C9B6'], [.5, '#C0B19C'], [1, '#DED2C0']],
    divider: '#BFAEA066', mutedMark: '#856B44',
    bannerStops: [[0, '#EFE6D7'], [.6, '#E6D9C5'], [1, '#EFE6D700']],
  },
  'slate-bauhaus': {
    id: 'slate-bauhaus', dark: true, ornament: 'swiss',
    ivory: '#F4F6FA', paper: '#D4DCE6', gold: '#EC6C25',
    accentStops: [[0, '#FF8A47'], [.52, '#EC6C25'], [1, '#C44E12']],
    flourishStops: [[0, '#D45717'], [.4, '#FF8B4A'], [1, '#EC6C25']],
    ruleStops: [[0, '#EC6C25'], [.28, '#6B778C'], [1, '#2D354244']],
    bgStops: [[0, '#212731'], [.26, '#171B22'], [.62, '#1B2029'], [1, '#252C38']],
    discTop: [[0, '#2C3340'], [.3, '#1F242E'], [1, '#14181F']],
    discSide: [[0, '#59331E'], [.24, '#222630'], [.7, '#161A21'], [1, '#171B2200']],
    rimSide: [[0, '#FFC49E'], [.2, '#EC6C25'], [.55, '#6E381B48'], [1, '#171B2200']],
    glowFoot: [[0, '#B8511C4D'], [.45, '#592B1428'], [1, '#171B2200']],
    discFoot: [[0, '#593624'], [.2, '#2F2929'], [.55, '#1D222B'], [1, '#13171D']],
    rimFoot: [[0, '#6E3C2200'], [.3, '#EC6C2588'], [.62, '#FFC49E'], [1, '#C44E12']],
    shadowHot: '#EC6C25',
    glassHotFill: [[0, '#C7581E52'], [.2, '#242A35F2'], [.65, '#191E26F5'], [1, '#312A2AD9']],
    glassColdFill: [[0, '#4C586B66'], [.22, '#222833EB'], [.6, '#181C24F5'], [1, '#14181FF5']],
    glassHotStroke: [[0, '#FFC8A6'], [.18, '#EC6C25'], [.52, '#627087'], [.8, '#EC6C25'], [1, '#FFB585']],
    glassColdStroke: [[0, '#77859C'], [.28, '#4D586B'], [.66, '#343C4A'], [1, '#616E82']],
    divider: '#7D8CA359', mutedMark: '#9BA8BD',
    bannerStops: [[0, '#9E4618'], [.22, '#4A3832'], [.72, '#232934'], [1, '#171B2211']],
  },
  'plum-noir': {
    id: 'plum-noir', dark: true, ornament: 'orbital',
    ivory: '#F8F2FC', paper: '#E2D4EC', gold: '#C999FF',
    accentStops: [[0, '#E4C7FF'], [.52, '#C999FF'], [1, '#9B63E0']],
    flourishStops: [[0, '#8A52CF'], [.4, '#D6B0FF'], [1, '#B37BF2']],
    ruleStops: [[0, '#C999FF'], [.28, '#7A5E99'], [1, '#3B285244']],
    bgStops: [[0, '#251836'], [.25, '#181022'], [.6, '#1E132B'], [1, '#2C1B40']],
    discTop: [[0, '#36234D'], [.3, '#231733'], [1, '#140D1D']],
    discSide: [[0, '#4E2C6E'], [.24, '#241633'], [.7, '#170F21'], [1, '#18102200']],
    rimSide: [[0, '#F0DDFF'], [.2, '#C999FF'], [.55, '#643E9448'], [1, '#18102200']],
    glowFoot: [[0, '#8B59C94D'], [.45, '#4C2B7528'], [1, '#18102200']],
    discFoot: [[0, '#523475'], [.2, '#312047'], [.55, '#1F142E'], [1, '#130C1C']],
    rimFoot: [[0, '#5D3D8500'], [.3, '#C999FF88'], [.62, '#EBD4FF'], [1, '#9B63E0']],
    shadowHot: '#C999FF',
    glassHotFill: [[0, '#8F5FD154'], [.2, '#281B38F2'], [.65, '#1A1126F5'], [1, '#36224FD9']],
    glassColdFill: [[0, '#5D477866'], [.22, '#241833EB'], [.6, '#191124F5'], [1, '#140D1DF5']],
    glassHotStroke: [[0, '#F0DDFF'], [.18, '#C999FF'], [.5, '#7E57B5'], [.78, '#C999FF'], [1, '#E3C4FF']],
    glassColdStroke: [[0, '#8E75AD'], [.28, '#5E4978'], [.66, '#3F2F54'], [1, '#775E96']],
    divider: '#9E7EC759', mutedMark: '#B89BD9',
    bannerStops: [[0, '#6E45A3'], [.22, '#4A2E70'], [.72, '#27193B'], [1, '#18102211']],
  },
};

let T = THEMES['obsidian-gold'];

const glyphs = new Intl.Segmenter('zh-Hans', { granularity: 'grapheme' });
const words = new Intl.Segmenter('zh-Hans', { granularity: 'word' });
const graphemes = text => Array.from(glyphs.segment(text), item => item.segment);
const BREAK_AFTER = /[，、；。？！：,.!?;:—／/→+]/u;
const NO_START = /^[，、；。？！：,.!?;:…）》】」』”’）\])}]/u;
const NO_END = /[《〈（【「『“‘\[({]$/u;
const ARABIC = /[0-9０-９]+(?:[.,．，][0-9０-９]+)*/u;
const QUOTE_CLOSE = { '“': '”', '‘': '’', '「': '」', '『': '』', '（': '）', '(': ')', '【': '】', '《': '》', '〈': '〉', '"': '"' };

function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}

function selectFonts(theme = T) {
  let families = GlobalFonts.families;
  if (typeof families === 'string') families = JSON.parse(families);
  const names = new Set(families.map(entry => entry.family));
  const sansCandidate = ['Microsoft YaHei UI', 'Microsoft YaHei', 'Noto Sans CJK SC', 'Noto Sans SC', 'PingFang SC', 'SimHei'].find(name => names.has(name));
  const song = ['Noto Serif CJK SC', 'Source Han Serif SC', 'Noto Serif SC', 'Songti SC', 'STZhongsong', 'STSong', 'SimSun'].find(name => names.has(name)) || sansCandidate;
  if (!song) fail('font-missing', '黑金排版需要可用的中文字体，请先安装思源宋体、Noto CJK 或系统黑体。');
  const sans = sansCandidate || song;
  const sansNumber = ['Segoe UI', 'Arial', 'Helvetica Neue', 'Liberation Sans'].find(name => names.has(name)) || sans;
  const serifNumber = ['Times New Roman', 'Liberation Serif', 'Noto Serif', 'DejaVu Serif'].find(name => names.has(name)) || song;
  const useSans = ['swiss-grid', 'slate-bauhaus', 'cobalt-neon', 'apple-bento', 'apple-keynote'].includes(theme?.id);
  return {
    song: useSans ? sans : song,
    serifOnly: song,
    sansOnly: sans,
    number: useSans ? sansNumber : serifNumber,
    useSans,
  };
}

const font = (family, size, weight = 400, italic = false) => `${italic ? 'italic ' : ''}${weight} ${size}px "${family}"`;
const stops = (gradient, values) => {
  values.forEach(([at, color]) => gradient.addColorStop(at, color));
  return gradient;
};
const linear = (c, x, y, x2, y2, values) => stops(c.createLinearGradient(x, y, x2, y2), values);
const radial = (c, x, y, x2, y2, radius, values) => stops(c.createRadialGradient(x, y, 0, x2, y2, radius), values);

function line(c, x, y, x2, y2, color, width = 1) {
  c.beginPath();
  c.moveTo(x, y);
  c.lineTo(x2, y2);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}

function dot(c, x, y, radius, fill) {
  c.beginPath();
  c.arc(x, y, radius, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
}

function rule(c, x, y, width) {
  const color = linear(c, x, y, x + width, y, T.ruleStops);
  line(c, x, y, x + width, y, color, 1.3);
  line(c, x, y, x + Math.min(width * .15, 64), y, T.gold, 3);
}

function flourish(c, x, y, width) {
  if (T.ornament === 'apple') {
    const pillW = Math.min(width, 64);
    c.save();
    c.fillStyle = T.gold;
    c.beginPath();
    c.roundRect(x, y, pillW, 5, 2.5);
    c.fill();
    line(c, x + pillW + 12, y + 2.5, x + width, y + 2.5, T.divider, 1.2);
    c.restore();
    return;
  }
  if (T.id === 'swiss-grid' || T.id === 'klein-gallery' || T.id === 'slate-bauhaus') {
    c.fillStyle = T.gold;
    c.fillRect(x, y - 2, Math.min(width, 168), 8);
    line(c, x + Math.min(width, 168) + 12, y + 2, x + width, y + 2, T.divider, 1.8);
    return;
  }
  if (T.id === 'ft-salmon' || T.id === 'monocle-olive' || T.id === 'bordeaux-velvet' || T.id === 'ivory-champagne') {
    // Double parallel editorial rule
    line(c, x, y, x + width, y, T.gold, 3.2);
    line(c, x, y + 7, x + width, y + 7, T.divider, 1.2);
    return;
  }
  if (T.id === 'celadon-ink' || T.id === 'kyoto-washi' || T.id === 'kinfolk-linen' || T.id === 'matcha-studio') {
    // Clean single fine rule with solid square/circle terminal
    line(c, x, y + 3, x + width, y + 3, T.gold + 'AA', 1.8);
    c.fillStyle = T.gold;
    if (T.id === 'matcha-studio') dot(c, x + 5, y + 3, 4.5, T.gold);
    else c.fillRect(x, y - 1, 24, 8);
    return;
  }
  c.beginPath();
  c.moveTo(x, y + 12);
  c.bezierCurveTo(x + width * .18, y - 8, x + width * .48, y - 11, x + width * .55, y - 5);
  c.bezierCurveTo(x + width * .67, y + 5, x + width * .78, y - 14, x + width, y + 2);
  c.bezierCurveTo(x + width * .78, y - 5, x + width * .56, y + 7, x + width * .53, y + 2);
  c.bezierCurveTo(x + width * .48, y - 4, x + width * .2, y + 1, x, y + 12);
  c.fillStyle = linear(c, x, y, x + width, y, T.flourishStops);
  c.fill();
}

let _grainTileCanvas = null;

function getGrainTileCanvas() {
  if (_grainTileCanvas) return _grainTileCanvas;
  const size = 256;
  const tile = createCanvas(size, size);
  const tc = tile.getContext('2d');
  const img = tc.createImageData(size, size);
  const pixels = img.data;
  let seed = 0x52a8caff;
  for (let i = 0; i < pixels.length; i += 4) {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    const v = seed >>> 24;
    if (v < 96) {
      pixels[i] = 0; pixels[i + 1] = 0; pixels[i + 2] = 0; pixels[i + 3] = 96 - v;
    } else if (v > 160) {
      pixels[i] = 255; pixels[i + 1] = 255; pixels[i + 2] = 255; pixels[i + 3] = v - 160;
    }
  }
  tc.putImageData(img, 0, 0);
  _grainTileCanvas = tile;
  return tile;
}

function grain(c, amplitude = 1) {
  const pat = c.createPattern(getGrainTileCanvas(), 'repeat');
  if (!pat) return;
  c.save();
  c.globalAlpha = Math.max(0.01, Math.min(0.18, 0.08 * amplitude));
  c.fillStyle = pat;
  c.fillRect(0, 0, W, H);
  c.restore();
}

function background(c, cover, showDecor = true) {
  c.fillStyle = linear(c, 0, 0, W, H, T.bgStops);
  c.fillRect(0, 0, W, H);
  if (!showDecor) {
    grain(c, T.dark ? 0.5 : 0.3);
    return;
  }

  // 0. Apple Bento & Apple Keynote Spotless Studio Canvas
  if (T.ornament === 'apple') {
    if (T.dark) {
      c.fillStyle = radial(c, W * 0.5, 260, W * 0.5, 260, 820, [[0, '#2997FF1C'], [.55, '#0071E30A'], [1, '#00000000']]);
      c.fillRect(0, 0, W, H);
    } else {
      c.fillStyle = radial(c, W * 0.5, 180, W * 0.5, 180, 920, [[0, '#FFFFFFF0'], [.6, '#FFFFFF55'], [1, '#F5F5F700']]);
      c.fillRect(0, 0, W, H);
    }
    return;
  }

  // 1. Bauhaus Slate Industrial Blueprint (dark, sharp orthogonal coordinate grid, NO curved blobs!)
  if (T.id === 'slate-bauhaus') {
    for (let gx = L; gx <= R; gx += 90.5) line(c, gx, 64, gx, H - 64, '#9BA8BD1F', 1);
    for (let gy = 64; gy <= H - 64; gy += 90.5) line(c, L, gy, R, gy, '#9BA8BD1F', 1);
    c.strokeStyle = '#9BA8BD52';
    c.lineWidth = 1.6;
    c.strokeRect(L, 64, WIDTH, H - 128);
    // Bauhaus orange corner anchors
    c.fillStyle = T.gold;
    c.fillRect(L, 64, 56, 8);
    c.fillRect(L, 64, 8, 36);
    c.fillRect(R - 56, H - 72, 56, 8);
    grain(c, 0.65);
    return;
  }

  // 2. Monocle Pine & Brass British Editorial Magazine Frame (dark matte paper + double brass border)
  if (T.id === 'monocle-olive') {
    c.strokeStyle = '#D8AE5ECC';
    c.lineWidth = 2.6;
    c.strokeRect(36, 36, W - 72, H - 72);
    c.strokeStyle = '#D8AE5E66';
    c.lineWidth = 1.1;
    c.strokeRect(46, 46, W - 92, H - 92);
    line(c, L, 118, R, 118, '#D8AE5E55', 1.4);
    grain(c, 0.8);
    return;
  }

  // 3. Cobalt Deep-Sea HUD Telemetry Lab (dark sapphire + corner reticles + radar rings)
  if (T.id === 'cobalt-neon') {
    c.fillStyle = radial(c, W * 0.78, 340, W * 0.78, 340, 680, [[0, '#0284C736'], [.55, '#1D4ED814'], [1, '#0B101D00']]);
    c.fillRect(0, 0, W, H);
    for (let gx = L; gx <= R; gx += 181) line(c, gx, 52, gx, H - 52, '#38BDF818', 1);
    for (let gy = 110; gy <= H - 70; gy += 181) line(c, L, gy, R, gy, '#38BDF818', 1);
    c.save();
    c.strokeStyle = '#38BDF830';
    c.lineWidth = 1.2;
    for (const r of [160, 280, 410]) { c.beginPath(); c.arc(W - 140, 260, r, 0, Math.PI * 2); c.stroke(); }
    c.strokeStyle = T.gold;
    c.lineWidth = 2.4;
    const arm = 26;
    [[44, 44, 1, 1], [W - 44, 44, -1, 1], [44, H - 44, 1, -1], [W - 44, H - 44, -1, -1]].forEach(([cx, cy, sx, sy]) => {
      c.beginPath(); c.moveTo(cx, cy + sy * arm); c.lineTo(cx, cy); c.lineTo(cx + sx * arm, cy); c.stroke();
    });
    c.restore();
    grain(c, 0.65);
    return;
  }

  // 4. Bordeaux Velvet Haute-Couture Double Rose-Gold Silk Frame
  if (T.id === 'bordeaux-velvet') {
    c.fillStyle = radial(c, W * 0.5, 320, W * 0.5, 320, 860, [[0, '#59283455'], [.6, '#2B151D22'], [1, '#170B1000']]);
    c.fillRect(0, 0, W, H);
    c.strokeStyle = '#E8998D88';
    c.lineWidth = 1.8;
    c.strokeRect(40, 40, W - 80, H - 80);
    c.strokeStyle = '#E8998D3B';
    c.lineWidth = 1;
    c.strokeRect(50, 50, W - 100, H - 100);
    grain(c, 0.85);
    return;
  }

  // 5. Plum Noir Concentric Lunar Halo Velvet
  if (T.id === 'plum-noir') {
    c.fillStyle = radial(c, W / 2, 310, W / 2, 310, 620, [[0, '#8A52CF44'], [.5, '#4E2C6E24'], [1, '#18102200']]);
    c.fillRect(0, 0, W, H);
    c.save();
    for (const [r, alpha] of [[180, '48'], [270, '32'], [370, '20'], [480, '12']]) {
      c.beginPath();
      c.arc(W / 2, 310, r, 0, Math.PI * 2);
      c.strokeStyle = '#C999FF' + alpha;
      c.lineWidth = 1.5;
      c.stroke();
    }
    c.restore();
    grain(c, 0.8);
    return;
  }

  // 6. Signature Obsidian-Gold (and dark custom palettes): Metallic Rim-Lit Curved Discs
  if (T.dark) {
    c.fillStyle = radial(c, 620, 610, 588, 655, 1120, [[0, '#070809BA'], [.55, '#0B0C0C4D'], [1, '#1D191600']]);
    c.fillRect(0, 0, W, H);

    c.beginPath();
    c.moveTo(865, 0);
    c.bezierCurveTo(903, 159, 1061, 278, W, 323);
    c.lineTo(W, 0);
    c.closePath();
    c.fillStyle = linear(c, 878, 20, W, 310, T.discTop);
    c.fill();

    function sideEdge() {
      c.beginPath();
      c.moveTo(W + 8, cover ? 395 : 430);
      c.bezierCurveTo(1107, 470, 1012, 558, 961, 640);
      c.bezierCurveTo(865, 797, 855, 952, 901, 1074);
    }
    sideEdge();
    c.lineTo(W + 10, 1140);
    c.closePath();
    c.fillStyle = radial(c, 1226, 426, 1200, 555, 610, T.discSide);
    c.fill();
    sideEdge();
    c.save();
    c.shadowColor = T.shadowHot;
    c.shadowBlur = 28;
    c.strokeStyle = linear(c, W, 430, 892, 885, T.rimSide);
    c.lineWidth = 2;
    c.stroke();
    c.restore();

    c.fillStyle = radial(c, 861, 1558, 930, 1450, 600, T.glowFoot);
    c.fillRect(0, 900, W, H - 900);
    function footEdge() {
      c.beginPath();
      c.moveTo(246, H + 38);
      c.bezierCurveTo(572, 1511, 931, 1466, W + 12, 1419);
    }
    footEdge();
    c.lineTo(W + 12, H + 10);
    c.closePath();
    c.fillStyle = linear(c, 904, 1456, 949, H, T.discFoot);
    c.fill();
    footEdge();
    c.save();
    c.shadowColor = T.shadowHot;
    c.shadowBlur = 34;
    c.lineWidth = 2.2;
    c.strokeStyle = linear(c, 266, H, W, 1420, T.rimFoot);
    c.stroke();
    c.restore();
    grain(c, 1);
    return;
  }

  // 7. Financial Times Salmon Broadsheet Newspaper Masthead & Column Frame
  if (T.id === 'ft-salmon') {
    line(c, 44, 44, W - 44, 44, '#201815CC', 3.4);
    line(c, 44, 53, W - 44, 53, '#20181588', 1.2);
    line(c, 44, 44, 44, H - 44, '#20181540', 1.4);
    line(c, W - 44, 44, W - 44, H - 44, '#20181540', 1.4);
    line(c, 44, H - 44, W - 44, H - 44, '#20181599', 2.2);
    c.fillStyle = T.gold;
    c.fillRect(L, 72, 132, 9);
    grain(c, 0.55);
    return;
  }

  // 8. Swiss Modernist Exposed Coordinate Grid & Crosshairs
  if (T.ornament === 'swiss') {
    for (let x = L; x <= R; x += 271.5) line(c, x, 44, x, H - 44, '#94A3B842', 1);
    for (let y = 128; y <= H - 72; y += 248) line(c, 44, y, W - 44, y, '#94A3B842', 1);
    for (const x of [L, L + 543, R]) {
      for (const y of [128, 624, 1368]) {
        line(c, x - 11, y, x + 11, y, '#0F131999', 1.8);
        line(c, x, y - 11, x, y + 11, '#0F131999', 1.8);
      }
    }
    c.fillStyle = T.gold;
    c.fillRect(L, 54, 148, 14);
    line(c, L, 80, R, 80, '#0F1319CC', 2.2);
    line(c, L, H - 56, R, H - 56, '#0F1319CC', 2.2);
  } else if (T.ornament === 'klein') {
    // 9. Klein Gallery Full-Bleed Exhibition Top Banner
    c.fillStyle = T.gold;
    c.fillRect(0, 0, W, 86);
    c.fillStyle = '#FFFFFF';
    c.fillRect(L, 26, 34, 34);
    c.fillRect(L + 48, 26, 12, 34);
    c.fillRect(L + 74, 44, 52, 16);
    line(c, L, H - 56, R, H - 56, '#0F172A44', 2);
  } else if (T.ornament === 'botanical') {
    // 10. Matcha Studio Double Rounded Botanical Frame
    c.strokeStyle = '#4D7C4F88';
    c.lineWidth = 2.2;
    c.beginPath();
    c.roundRect(34, 34, W - 68, H - 68, 30);
    c.stroke();
    c.strokeStyle = '#4D7C4F44';
    c.lineWidth = 1.1;
    c.beginPath();
    c.roundRect(44, 44, W - 88, H - 88, 24);
    c.stroke();
    c.fillStyle = radial(c, 1020, 240, 1020, 240, 620, [[0, '#4D7C4F16'], [.55, '#8FA8930C'], [1, '#00000000']]);
    c.fillRect(0, 0, W, H);
  } else if (T.id === 'kyoto-washi') {
    // 11. Kyoto Washi Handmade Fiber Texture & Vertical Indigo Pillar
    c.strokeStyle = '#2D4A6340';
    c.lineWidth = 1.2;
    c.strokeRect(42, 42, W - 84, H - 84);
    // Organic handmade washi fiber strokes
    c.save();
    c.strokeStyle = '#B8A58B3A';
    c.lineWidth = 1.4;
    for (let i = 0; i < 28; i++) {
      const fx = ((i * 197) % (W - 160)) + 80;
      const fy = ((i * 263) % (H - 160)) + 80;
      c.beginPath();
      c.moveTo(fx, fy);
      c.quadraticCurveTo(fx + 18, fy - 9 + (i % 5) * 3, fx + 38, fy + ((i % 3) - 1) * 8);
      c.stroke();
    }
    c.restore();
  } else if (T.ornament === 'seal') {
    // 12. Song Celadon Classical Thick-Thin Bookbinding Frame & Vermilion Seal
    c.strokeStyle = '#162420CC';
    c.lineWidth = 4.2;
    c.strokeRect(34, 34, W - 68, H - 68);
    c.strokeStyle = '#16242066';
    c.lineWidth = 1.2;
    c.strokeRect(46, 46, W - 92, H - 92);
    c.save();
    c.fillStyle = '#B84A39';
    c.beginPath();
    c.roundRect(R - 48, 1536, 46, 46, 4);
    c.fill();
    c.strokeStyle = '#ECF2EECC';
    c.lineWidth = 1.4;
    c.strokeRect(R - 43, 1541, 36, 36);
    c.restore();
  } else if (T.id === 'ivory-champagne') {
    // 13. Quiet-Luxury Double Antique Champagne Hairline Frame
    c.strokeStyle = '#B0894999';
    c.lineWidth = 1.6;
    c.strokeRect(36, 36, W - 72, H - 72);
    c.strokeStyle = '#B089494D';
    c.lineWidth = 1;
    c.strokeRect(46, 46, W - 92, H - 92);
  } else {
    // 14. Kinfolk Linen Warm Magazine Double Frame
    c.strokeStyle = '#8C624866';
    c.lineWidth = 1.8;
    c.strokeRect(38, 38, W - 76, H - 76);
    c.strokeStyle = '#C85A3238';
    c.lineWidth = 1;
    c.strokeRect(48, 48, W - 96, H - 96);
    c.fillStyle = radial(c, 980, 280, 980, 280, 680, [[0, '#C85A3214'], [.55, '#D4A3730D'], [1, '#00000000']]);
    c.fillRect(0, 0, W, H);
  }
  grain(c, 0.55);
}

function cardRadiusForTheme() {
  if (T.ornament === 'apple') return 28;
  if (['swiss-grid', 'klein-gallery', 'ft-salmon', 'kyoto-washi', 'ivory-champagne'].includes(T.id)) return 0;
  if (['slate-bauhaus', 'celadon-ink', 'monocle-olive'].includes(T.id)) return 4;
  if (['kinfolk-linen', 'bordeaux-velvet'].includes(T.id)) return 6;
  if (T.id === 'cobalt-neon') return 12;
  if (T.id === 'matcha-studio') return 24;
  return 20;
}

function glass(c, x, y, w, h, hot = false) {
  const radius = cardRadiusForTheme();
  c.save();
  c.beginPath();
  if (radius > 0) c.roundRect(x, y, w, h, radius);
  else c.rect(x, y, w, h);
  c.fillStyle = linear(c, x, y, x + w * .55, y + h, hot ? T.glassHotFill : T.glassColdFill);
  if (T.ornament === 'apple') {
    if (!T.dark) {
      c.shadowColor = hot ? 'rgba(0, 113, 227, 0.10)' : 'rgba(0, 0, 0, 0.055)';
      c.shadowBlur = hot ? 34 : 26;
      c.shadowOffsetY = 10;
    }
    c.fill();
    c.shadowOffsetY = 0;
    c.shadowBlur = 0;
    c.lineWidth = hot ? 1.8 : 1.2;
    c.strokeStyle = hot ? T.gold + (T.dark ? '99' : '66') : (T.dark ? 'rgba(255,255,255,0.13)' : '#E2E2E7');
    c.stroke();
    if (T.dark) {
      line(c, x + 28, y + 1.5, x + w - 28, y + 1.5, hot ? T.gold + '66' : 'rgba(255,255,255,0.20)', 1);
    }
    c.restore();
    return;
  }
  if (!T.dark && !['swiss-grid', 'ft-salmon', 'kyoto-washi', 'ivory-champagne'].includes(T.id)) {
    c.shadowColor = hot ? T.shadowHot : '#00000010';
    c.shadowBlur = hot ? 24 : 14;
    c.shadowOffsetY = 5;
  }
  c.fill();
  c.shadowOffsetY = 0;

  if (T.id === 'swiss-grid') {
    c.lineWidth = hot ? 2.4 : 1.6;
    c.strokeStyle = '#111317';
    c.stroke();
    if (hot) { c.fillStyle = T.gold; c.fillRect(x, y, w, 10); }
    else { c.fillStyle = '#111317'; c.fillRect(x, y, 6, h); }
    c.restore();
    return;
  }
  if (T.id === 'klein-gallery') {
    c.lineWidth = 2;
    c.strokeStyle = hot ? T.gold : '#0F172A';
    c.stroke();
    c.fillStyle = T.gold;
    if (hot) c.fillRect(x, y, 14, h);
    else c.fillRect(x, y, w, 5);
    c.restore();
    return;
  }
  if (T.id === 'ft-salmon') {
    c.lineWidth = 1.4;
    c.strokeStyle = '#20181566';
    c.stroke();
    line(c, x, y, x + w, y, hot ? T.gold : '#201815CC', hot ? 4.5 : 2.6);
    c.restore();
    return;
  }
  if (T.id === 'slate-bauhaus') {
    c.lineWidth = hot ? 2 : 1.4;
    c.strokeStyle = hot ? T.gold : '#77859C88';
    c.stroke();
    c.fillStyle = T.gold;
    c.fillRect(x - 1, y - 1, 10, 10);
    if (hot) c.fillRect(x + w - 9, y + h - 9, 10, 10);
    c.restore();
    return;
  }
  if (T.id === 'bordeaux-velvet') {
    c.lineWidth = hot ? 2 : 1.3;
    c.strokeStyle = linear(c, x, y, x + w, y + h, hot ? T.glassHotStroke : T.glassColdStroke);
    c.stroke();
    c.strokeStyle = '#E8998D36';
    c.lineWidth = 1;
    c.strokeRect(x + 9, y + 9, Math.max(4, w - 18), Math.max(4, h - 18));
    c.restore();
    return;
  }
  if (T.id === 'kyoto-washi' || T.id === 'ivory-champagne') {
    c.lineWidth = hot ? 1.8 : 1.15;
    c.strokeStyle = hot ? T.gold : T.gold + '78';
    c.stroke();
    if (hot && T.id === 'kyoto-washi') { c.fillStyle = T.gold; c.fillRect(x, y, 7, h); }
    c.restore();
    return;
  }
  if (T.id === 'celadon-ink' || T.id === 'monocle-olive') {
    c.lineWidth = hot ? 1.8 : 1.2;
    c.strokeStyle = hot ? T.gold : T.divider;
    c.stroke();
    line(c, x, y + 6, x + w, y + 6, T.gold + '55', 1);
    c.restore();
    return;
  }

  c.lineWidth = hot ? 1.85 : 1.2;
  c.strokeStyle = linear(c, x, y, x + w, y + h, hot ? T.glassHotStroke : T.glassColdStroke);
  if (T.dark && hot) { c.shadowColor = T.shadowHot; c.shadowBlur = 24; }
  c.stroke();
  c.shadowBlur = 0;
  c.clip();
  if (T.ornament === 'botanical' && hot) {
    c.fillStyle = T.gold;
    c.fillRect(x, y, 8, h);
  } else if (T.dark) {
    c.fillStyle = radial(c, x + 24, y + 6, x + 107, y + 10, Math.min(560, w), [[0, hot ? T.gold + '38' : T.gold + '18'], [.38, T.gold + '0C'], [1, T.gold + '00']]);
    c.fillRect(x, y, w, h);
    line(c, x + 25, y + 2, x + w * .68, y + 2, linear(c, x, y, x + w * .68, y, [[0, '#FFFFFF11'], [.22, '#FFFFFF66'], [1, '#FFFFFF00']]), 1);
  }
  c.restore();
}

function mark(c, x, y, mode = 'diamond', color = T.gold) {
  c.save();
  c.translate(x, y);
  if (T.ornament === 'apple') {
    if (mode === 'check') {
      c.fillStyle = color + '22';
      c.beginPath();
      c.arc(0, 0, 12, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = color;
      c.lineWidth = 2.4;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(-5, 0.5); c.lineTo(-1.5, 4); c.lineTo(5.5, -4);
      c.stroke();
    } else {
      dot(c, 0, 0, 5.5, color);
    }
    c.restore();
    return;
  }
  if (['swiss-grid', 'klein-gallery', 'slate-bauhaus', 'ft-salmon'].includes(T.id) && mode !== 'check') {
    c.fillStyle = color;
    c.fillRect(-8, -8, 16, 16);
    c.restore();
    return;
  }
  if (['celadon-ink', 'kyoto-washi'].includes(T.id) && mode !== 'check') {
    c.strokeStyle = color;
    c.lineWidth = 2;
    c.strokeRect(-9, -9, 18, 18);
    c.fillStyle = color;
    c.fillRect(-3.5, -3.5, 7, 7);
    c.restore();
    return;
  }
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.strokeStyle = color;
  c.lineWidth = 2.3;
  c.beginPath();
  if (mode === 'check') {
    c.roundRect(-11, -11, 22, 22, 4);
    c.moveTo(-5, 0); c.lineTo(-1, 4); c.lineTo(6, -5);
  } else if (mode === 'circle') {
    c.arc(0, 0, 10, 0, Math.PI * 2);
  } else {
    c.moveTo(0, -11); c.lineTo(11, 0); c.lineTo(0, 11); c.lineTo(-11, 0); c.closePath();
  }
  c.stroke();
  if (mode !== 'check') dot(c, 0, 0, 2.9, color);
  c.restore();
}

const APPLE_CHART_PALETTE = ['#0071E3', '#34C759', '#5856D6', '#FF9500', '#AF52DE', '#5AC8FA'];

function pickSfIconKind(text = '') {
  const s = String(text || '');
  if (/(数据|比例|柱状|统计|趋势|增长|收益|成本|%|\+)/i.test(s)) return 'chart';
  if (/(速度|快|效率|即刻|瞬间|脉冲|功率|算力|性能|turbo|fast|bolt|high)/i.test(s)) return 'bolt';
  if (/(时间|分钟|小时|节奏|周期|排期|日程|慢|快|time|clock)/i.test(s)) return 'clock';
  if (/(架构|深度|模型|推理|芯片|系统|工程|xhigh|pro|cpu|agent|code)/i.test(s)) return 'cpu';
  if (/(检查|核对|验证|边界|安全|避坑|清单|通过|验收|check|verify)/i.test(s)) return 'shield';
  if (/(分层|结构|模块|拆解|框架|多维|步骤|layer|bento)/i.test(s)) return 'layers';
  if (/(对比|档位|选择|开关|参数|配置|medium|mode|slider)/i.test(s)) return 'sliders';
  if (/(目标|核心|关键|定位|聚焦|痛点|结论|重点|target)/i.test(s)) return 'target';
  if (/(指南|方向|思路|视角|路线|路径|nav|compass)/i.test(s)) return 'compass';
  if (/(文案|阅读|文章|书籍|案例|内容|笔记|专栏|book)/i.test(s)) return 'book';
  if (/(网格|矩阵|汇总|全览|工具|grid)/i.test(s)) return 'grid';
  if (/(亮点|精选|美学|质感|体验|star)/i.test(s)) return 'star';
  return 'spark';
}

function drawSfIcon(c, kind, cx, cy, size, color) {
  const r = size * 0.44;
  c.save();
  c.translate(cx, cy);
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineWidth = Math.max(1.8, size * 0.088);
  c.lineCap = 'round';
  c.lineJoin = 'round';
  if (kind === 'bolt') {
    c.beginPath();
    c.moveTo(r * 0.14, -r * 0.92); c.lineTo(-r * 0.56, r * 0.08); c.lineTo(r * 0.04, r * 0.08);
    c.lineTo(-r * 0.14, r * 0.92); c.lineTo(r * 0.56, -r * 0.08); c.lineTo(-r * 0.04, -r * 0.08);
    c.closePath(); c.stroke();
  } else if (kind === 'chart') {
    c.beginPath(); c.roundRect(-r * 0.78, r * 0.15, r * 0.34, r * 0.65, r * 0.08); c.fill();
    c.beginPath(); c.roundRect(-r * 0.17, -r * 0.32, r * 0.34, r * 1.12, r * 0.08); c.fill();
    c.beginPath(); c.roundRect(r * 0.44, -r * 0.76, r * 0.34, r * 1.56, r * 0.08); c.fill();
  } else if (kind === 'clock') {
    c.beginPath(); c.arc(0, 0, r * 0.84, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(0, -r * 0.46); c.lineTo(0, 0); c.lineTo(r * 0.38, r * 0.24); c.stroke();
  } else if (kind === 'cpu') {
    c.beginPath(); c.roundRect(-r * 0.52, -r * 0.52, r * 1.04, r * 1.04, r * 0.18); c.stroke();
    c.beginPath(); c.roundRect(-r * 0.2, -r * 0.2, r * 0.4, r * 0.4, r * 0.08); c.fill();
    for (const p of [-0.26, 0.26]) {
      line(c, p * r, -r * 0.52, p * r, -r * 0.82, color, c.lineWidth);
      line(c, p * r, r * 0.52, p * r, r * 0.82, color, c.lineWidth);
      line(c, -r * 0.52, p * r, -r * 0.82, p * r, color, c.lineWidth);
      line(c, r * 0.52, p * r, r * 0.82, p * r, color, c.lineWidth);
    }
  } else if (kind === 'shield') {
    c.beginPath();
    c.moveTo(0, -r * 0.86); c.lineTo(r * 0.72, -r * 0.48); c.lineTo(r * 0.62, r * 0.22);
    c.quadraticCurveTo(0, r * 0.9, 0, r * 0.9); c.quadraticCurveTo(0, r * 0.9, -r * 0.62, r * 0.22);
    c.lineTo(-r * 0.72, -r * 0.48); c.closePath(); c.stroke();
    c.beginPath(); c.moveTo(-r * 0.24, r * 0.02); c.lineTo(-r * 0.04, r * 0.24); c.lineTo(r * 0.32, -r * 0.18); c.stroke();
  } else if (kind === 'layers') {
    c.beginPath(); c.moveTo(0, -r * 0.8); c.lineTo(r * 0.84, -r * 0.32); c.lineTo(0, r * 0.16); c.lineTo(-r * 0.84, -r * 0.32); c.closePath(); c.stroke();
    c.beginPath(); c.moveTo(-r * 0.78, r * 0.14); c.lineTo(0, r * 0.58); c.lineTo(r * 0.78, r * 0.14); c.stroke();
    c.beginPath(); c.moveTo(-r * 0.78, r * 0.48); c.lineTo(0, r * 0.92); c.lineTo(r * 0.78, r * 0.48); c.stroke();
  } else if (kind === 'sliders') {
    for (const [yy, dx] of [[-r * 0.46, -r * 0.24], [0, r * 0.32], [r * 0.46, -r * 0.08]]) {
      line(c, -r * 0.8, yy, r * 0.8, yy, color, c.lineWidth);
      c.beginPath(); c.arc(dx, yy, r * 0.18, 0, Math.PI * 2); c.fill();
    }
  } else if (kind === 'target') {
    c.beginPath(); c.arc(0, 0, r * 0.84, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(0, 0, r * 0.46, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.arc(0, 0, r * 0.16, 0, Math.PI * 2); c.fill();
  } else if (kind === 'compass') {
    c.beginPath(); c.arc(0, 0, r * 0.84, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(r * 0.36, -r * 0.36); c.lineTo(r * 0.1, r * 0.1); c.lineTo(-r * 0.36, r * 0.36); c.lineTo(-r * 0.1, -r * 0.1); c.closePath(); c.stroke();
  } else if (kind === 'book') {
    c.beginPath(); c.roundRect(-r * 0.74, -r * 0.68, r * 1.48, r * 1.36, r * 0.18); c.stroke();
    line(c, 0, -r * 0.66, 0, r * 0.66, color, c.lineWidth * 0.9);
  } else if (kind === 'grid') {
    c.beginPath();
    c.roundRect(-r * 0.76, -r * 0.76, r * 0.64, r * 0.64, r * 0.16);
    c.roundRect(r * 0.12, -r * 0.76, r * 0.64, r * 0.64, r * 0.16);
    c.roundRect(-r * 0.76, r * 0.12, r * 0.64, r * 0.64, r * 0.16);
    c.roundRect(r * 0.12, r * 0.12, r * 0.64, r * 0.64, r * 0.16);
    c.stroke();
  } else if (kind === 'star') {
    c.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4;
      const rad = i % 2 === 0 ? r * 0.88 : r * 0.34;
      if (i === 0) c.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
      else c.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
    }
    c.closePath(); c.stroke();
  } else {
    c.beginPath();
    c.moveTo(0, -r * 0.88);
    c.quadraticCurveTo(0, 0, r * 0.88, 0);
    c.quadraticCurveTo(0, 0, 0, r * 0.88);
    c.quadraticCurveTo(0, 0, -r * 0.88, 0);
    c.quadraticCurveTo(0, 0, 0, -r * 0.88);
    c.fill();
  }
  c.restore();
}

function drawAppleIconBadge(c, textOrKind, x, y, boxSize = 40, active = false) {
  const kind = pickSfIconKind(textOrKind);
  c.save();
  c.beginPath();
  c.roundRect(x, y, boxSize, boxSize, Math.round(boxSize * 0.3));
  c.fillStyle = active ? T.gold : (T.gold + (T.dark ? '26' : '18'));
  c.fill();
  c.restore();
  drawSfIcon(c, kind, x + boxSize / 2, y + boxSize / 2, boxSize * 0.62, active ? '#FFFFFF' : T.gold);
}

function drawSquircleArtTile(c, img, x, y, w, h, radius = 28) {
  c.save();
  if (!T.dark) {
    c.shadowColor = 'rgba(0, 0, 0, 0.085)';
    c.shadowBlur = 32;
    c.shadowOffsetY = 12;
  }
  c.beginPath();
  c.roundRect(x, y, w, h, radius);
  c.fillStyle = T.dark ? '#161618' : '#FFFFFF';
  c.fill();
  c.shadowBlur = 0;
  c.shadowOffsetY = 0;
  c.clip();
  const imgRatio = img.width / Math.max(1, img.height);
  const boxRatio = w / Math.max(1, h);
  let dw, dh, dx, dy;
  if (imgRatio > boxRatio) { dh = h; dw = h * imgRatio; dx = x + (w - dw) / 2; dy = y; }
  else { dw = w; dh = w / imgRatio; dx = x; dy = y + (h - dh) / 2; }
  c.drawImage(img, dx, dy, dw, dh);
  c.restore();
  c.save();
  c.beginPath();
  c.roundRect(x, y, w, h, radius);
  c.strokeStyle = T.dark ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.065)';
  c.lineWidth = 1.4;
  c.stroke();
  c.restore();
}

function splitCopy(copy, separators) {
  const parts = [];
  const closers = [];
  let start = 0;
  for (let i = 0; i < copy.length; i++) {
    const ch = copy[i];
    if (closers.at(-1) === ch) closers.pop();
    else if (QUOTE_CLOSE[ch]) closers.push(QUOTE_CLOSE[ch]);
    if (ch !== '\n' && (closers.length || !separators.test(ch))) continue;
    if (/[.,．，/／]/u.test(ch) && /[0-9０-９]/u.test(copy[i - 1] || '') && /[0-9０-９]/u.test(copy[i + 1] || '')) continue;
    while (i + 1 < copy.length && /[。！？!?；;,，、…\r\t ]/u.test(copy[i + 1])) i++;
    const part = copy.slice(start, i + 1).trim();
    if (part) parts.push(part);
    start = i + 1;
  }
  const last = copy.slice(start).trim();
  if (last) parts.push(last);
  return parts;
}

function copyGroups(copy, layout) {
  if (layout === 'table' && copy.includes('\n')) {
    const rawLines = copy.split(/\r?\n/u).map(v => v.trim()).filter(Boolean);
    if (rawLines.length >= 2) return rawLines;
  }
  let groups = splitCopy(copy, /[。！？!?；;→]/u);
  if (groups.length <= 2 && layout !== 'editorial' && layout !== 'stat') {
    const detailed = groups.flatMap(group => {
      const clause = splitCopy(group, /[，,]/u);
      if (layout !== 'cover' && clause.length > 1 && clause.length <= 4 && clause.every(value => graphemes(parseMarkedText(value).plain).length >= 6)) return clause;
      if (layout !== 'steps' && clause.length === 1 && graphemes(parseMarkedText(group).plain).length <= 85) {
        const list = splitCopy(group, /[、／/]/u);
        if (list.length >= 2 && list.length <= 5 && list.every(value => graphemes(parseMarkedText(value).plain).length >= 3)) return list;
      }
      return [group];
    });
    if (detailed.length <= 5) groups = detailed;
  }
  if (groups.length > 7) return copy.split(/\r?\n/u).map(value => value.trim()).filter(Boolean);
  return groups;
}

const KICKER = /^(?:教学虚构|虚构示例|示例情境|情境假设|注意|提示|说明|预先说明|适用范围|使用前提|前提)(?:[。！!：:，,、；;·\s]|$)/u;
const TAKEAWAY = /^(?:因此|所以|最后|结论|总结|结果|记住|关键是|最终|这一步|现在)[：:，,、；;\s\p{Script=Han}]/u;
const STEP_LABEL = /^(?:[0-9０-９]+(?:[.．][0-9０-９]+)?\s*(?:分钟|秒钟|小时|天|秒|分)(?![析布类])(?:[：:、，, ]|$)?|第[一二三四五六七八九十0-9]+[步阶段][：:、，, ]?|[①②③④⑤⑥⑦⑧⑨⑩]|[0-9]{1,2}[.)）、．](?![0-9]))/u;
function groupLabel(text, steps = false) {
  const match = steps ? text.match(STEP_LABEL)?.[0] : undefined;
  if (match && match.trimEnd().length < text.trim().length) return [match.trimEnd(), text.slice(match.length).trimStart()];
  const colon = text.search(/[：:]/u);
  if (colon > 0 && colon < text.length - 1 && colon <= 20 && !/[，。！？“”「」；]/u.test(text.slice(0, colon))) {
    return [text.slice(0, colon + 1), text.slice(colon + 1).trimStart()];
  }
  return ['', text];
}

function accentsFor(text) {
  const { plain, marks } = parseMarkedText(text);
  if (marks.length) return null;
  const number = plain.match(ARABIC);
  if (number) return { value: number[0], offset: number.index, numeric: true };
  const ordinal = plain.match(/[一二三四五六七八九十百千万两]+(?=件|个|步|维|层|分钟|小时|天|次|条|种|页)/u);
  if (ordinal) return { value: ordinal[0], offset: ordinal.index, numeric: false };
  const leading = plain.match(/^[\p{Script=Han}]{2,6}(?=[：:，、／/])/u);
  if (leading && leading[0].length * 1.5 < plain.length) return { value: leading[0], offset: 0, numeric: false };
  const tokens = [...words.segment(plain)].filter(item => item.isWordLike && /^[\p{Script=Han}]{2,4}$/u.test(item.segment));
  const chosen = tokens.at(-1);
  return chosen && plain.length >= 6 ? { value: chosen.segment, offset: chosen.index, numeric: false } : null;
}

function typeEngine(c, fonts, { scaleFactor = 1 } = {}) {
  const cache = new Map();
  function layoutText(text, size, style, accent = null, offset = 0, marks = []) {
    const runs = [];
    const put = (value, { high = false, numeric = false, hl = false, bold = false } = {}) => {
      if (!value) return;
      const px = size * (numeric ? (style === 'title' ? 1.37 : 1.2) : 1);
      const family = numeric ? fonts.number : fonts.song;
      const weight = (hl || bold) ? 750 : (style === 'body' ? 500 : 750);
      const face = font(family, px, weight, numeric && T.ornament !== 'apple');
      const key = `${face}\u0000${value}`;
      let rawWidth = cache.get(key);
      if (rawWidth === undefined) {
        c.font = face;
        rawWidth = c.measureText(value).width;
        cache.set(key, rawWidth);
      }
      const hlPad = hl ? Math.max(5, Math.round(size * 0.14)) : 0;
      runs.push({ value, face, width: rawWidth + hlPad * 2, high, hl, hlPad });
    };
    const localEnd = offset + text.length;
    const cuts = new Set([0, text.length]);
    if (accent && accent.offset + accent.value.length > offset && accent.offset < localEnd) {
      cuts.add(Math.max(0, accent.offset - offset));
      cuts.add(Math.min(text.length, accent.offset + accent.value.length - offset));
    }
    for (const m of marks) {
      if (m.end > offset && m.start < localEnd) {
        cuts.add(Math.max(0, m.start - offset));
        cuts.add(Math.min(text.length, m.end - offset));
      }
    }
    const sorted = [...cuts].sort((a, b) => a - b);
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i], b = sorted[i + 1];
      if (b <= a) continue;
      const gStart = offset + a, gEnd = offset + b;
      const isAccent = !!(accent && gStart >= accent.offset && gEnd <= accent.offset + accent.value.length);
      const markHit = marks.find(m => gStart >= m.start && gEnd <= m.end);
      const hl = markHit?.kind === 'hl';
      const bold = markHit?.kind === 'bold';
      put(text.slice(a, b), { high: isAccent || bold, numeric: isAccent && accent.numeric && !hl, hl, bold });
    }
    return { runs, width: runs.reduce((sum, run) => sum + run.width, 0) };
  }

  function wrap(rawText, size, width, style, accent, rowLimit) {
    const { plain, marks } = parseMarkedText(rawText);
    const rows = [];
    let offset = 0;
    for (const paragraph of plain.split('\n')) {
      const chars = graphemes(paragraph);
      const ends = new Set([...words.segment(paragraph)].map(item => item.index + item.segment.length));
      if (rows.length >= rowLimit) return null;
      if (!chars.length) rows.push({ runs: [], width: 0 });
      let start = 0, startOffset = 0;
      while (start < chars.length) {
        if (rows.length >= rowLimit) return null;
        let next = start, candidate = '', best = null;
        const options = [];
        while (next < chars.length) {
          const value = candidate + chars[next];
          const measured = layoutText(value, size, style, accent, offset + startOffset, marks);
          if (measured.width > width) break;
          candidate = value;
          next++;
          best = { next, value, measured };
          if (!NO_END.test(value) && !NO_START.test(chars[next] || '')) options.push(best);
        }
        if (!best) return null;
        if (next < chars.length) {
          const threshold = style === 'title' ? .51 : .68;
          const legal = options.filter(option => {
            const cut = offset + startOffset + option.value.length;
            if (accent && cut > accent.offset && cut < accent.offset + accent.value.length) return false;
            for (const m of marks) if (m.end - m.start <= 10 && cut > m.start && cut < m.end) return false;
            return true;
          });
          const preferred = legal.filter(option => option.measured.width > width * threshold);
          const afterPunctuation = preferred.filter(option => BREAK_AFTER.test(option.value.at(-1)));
          const wordEnd = preferred.filter(option => ends.has(startOffset + option.value.length));
          best = afterPunctuation.at(-1) ?? wordEnd.at(-1) ?? legal.at(-1) ?? best;
        }
        rows.push(best.measured);
        start = best.next;
        startOffset += best.value.length;
      }
      offset += paragraph.length + 1;
    }
    return rows;
  }

  function fit(text, { width, max, min = max, maxHeight = H, maxLines = Infinity, style = 'body', gap = 1.48, accent = null }) {
    const startMax = scaleFactor === 1 ? max : Math.max(16, Math.round(max * scaleFactor));
    const endMin = scaleFactor === 1 ? min : Math.max(16, Math.round(min * Math.min(1, scaleFactor)));
    for (let size = startMax; size >= endMin; size = size === endMin ? endMin - 1 : Math.max(endMin, size - 2)) {
      const rowLimit = Math.min(maxLines, Math.floor(maxHeight / (size * gap)));
      const rows = wrap(text, size, width, style, accent, rowLimit);
      if (rows) {
        return { rows, size, height: rows.length * size * gap, step: size * gap };
      }
    }
    return null;
  }

  function fitSafe(text, opts) {
    const direct = fit(text, opts);
    if (direct) return direct;
    const baseMin = opts.min ?? opts.max ?? 18;
    const floorSize = Math.max(12, Math.round(baseMin * 0.68));
    const softMax = Math.max(floorSize, Math.min(baseMin, opts.max ?? baseMin));
    const shrunk = fit(text, { ...opts, max: softMax, min: floorSize, accent: opts.accent ?? null });
    if (shrunk) return shrunk;

    const { plain } = parseMarkedText(text);
    const chars = graphemes(plain.trim());
    if (!chars.length) return null;
    for (const trySize of [floorSize, 12]) {
      const rawMaxLines = Math.max(1, Math.min(opts.maxLines ?? Infinity, Math.floor((opts.maxHeight ?? H) / (trySize * (opts.gap ?? 1.48)))));
      const wrapDirect = wrap(plain.trim(), trySize, opts.width, opts.style ?? 'body', null, rawMaxLines);
      if (wrapDirect) {
        const g = opts.gap ?? 1.48;
        return { rows: wrapDirect, size: trySize, height: wrapDirect.length * trySize * g, step: trySize * g };
      }
      let lo = 1, hi = chars.length, bestPlan = null;
      while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        const candidate = `${chars.slice(0, mid).join('').replace(/[，。、；：！？\s]+$/u, '') || chars.slice(0, mid).join('')}…`;
        const rows = wrap(candidate, trySize, opts.width, opts.style ?? 'body', null, rawMaxLines);
        if (rows) {
          const g = opts.gap ?? 1.48;
          bestPlan = { rows, size: trySize, height: rows.length * trySize * g, step: trySize * g };
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      if (bestPlan) return bestPlan;
    }
    return null;
  }

  function paint(plan, x, y, color = T.paper, align = null, clipRect = null) {
    let emphasis = null;
    if (clipRect) {
      c.save();
      c.beginPath();
      c.rect(clipRect.x, clipRect.y, clipRect.w, clipRect.h);
      c.clip();
    }
    c.textBaseline = 'alphabetic';
    for (let i = 0; i < plan.rows.length; i++) {
      const row = plan.rows[i], base = y + i * plan.step + plan.size * .9;
      let runX = x;
      if (align) runX += (align - row.width) / 2;
      for (const run of row.runs) {
        if (run.hl) {
          const pillY = base - plan.size * 0.9;
          const pillH = plan.size * 1.14;
          const pillR = Math.max(7, Math.round(plan.size * 0.22));
          c.save();
          c.beginPath();
          c.roundRect(runX + 1, pillY, Math.max(10, run.width - 2), pillH, pillR);
          c.fillStyle = T.dark ? T.gold + '3A' : T.gold + '26';
          c.fill();
          c.strokeStyle = T.gold + (T.dark ? '99' : '66');
          c.lineWidth = Math.max(1.2, plan.size * 0.032);
          c.stroke();
          c.restore();
          c.font = run.face;
          c.fillStyle = T.ivory;
          c.fillText(run.value, runX + (run.hlPad || 0), base);
          emphasis = { x: runX, y: base, width: run.width, hl: true };
        } else {
          c.font = run.face;
          c.fillStyle = run.high ? linear(c, 0, base - plan.size, 0, base + 4, T.accentStops) : color;
          c.fillText(run.value, runX, base);
          if (run.high) emphasis = { x: runX, y: base, width: run.width };
        }
        runX += run.width;
      }
    }
    if (clipRect) c.restore();
    return emphasis;
  }
  return { fit, fitSafe, paint };
}

function titleBlock(c, type, heading, cover, { alignCenter = false, showDecor = true } = {}) {
  if (!heading.trim()) return 175;
  const max = cover ? 158 : 146;
  const min = cover ? 46 : 42;
  const accent = accentsFor(heading);
  const width = WIDTH - 8;
  const plan = type.fit(heading, { width, max, min, maxHeight: cover ? 424 : 405, maxLines: 3, style: 'title', gap: 1.18, accent })
    || type.fitSafe(heading, { width, max: 48, min: 34, maxHeight: cover ? 424 : 405, maxLines: 4, style: 'title', gap: 1.18, accent });
  if (!plan) fail('text-overflow', '这一页标题超出版面，请精简或拆页。');
  const y = plan.rows.length === 1 ? 155 : 138;
  const emphasis = type.paint(plan, L + 2, y, T.ivory, alignCenter ? width : null);
  const lastBaseline = y + (plan.rows.length - 1) * plan.step + plan.size * .9;
  const wide = Math.max(...plan.rows.map(row => row.width));
  const underlineWidth = alignCenter
    ? Math.min(360, Math.max(150, wide * .42))
    : (emphasis?.y === lastBaseline ? Math.max(130, emphasis.width + 54) : Math.min(390, wide * .46));
  const underlineX = alignCenter
    ? L + (WIDTH - underlineWidth) / 2
    : (emphasis?.y === lastBaseline ? Math.min(R - underlineWidth - 12, emphasis.x - 6) : L);
  const underlineY = lastBaseline + plan.size * .18 + (emphasis?.hl ? 24 : 12);
  if (showDecor) flourish(c, underlineX, underlineY, underlineWidth);
  else line(c, underlineX, underlineY + 2, underlineX + underlineWidth, underlineY + 2, T.gold, 2.4);
  return underlineY + 50;
}

function planText(type, text, width, size, style = 'body', gap = 1.46, maxLines = Infinity, minSize = size) {
  const accent = style === 'body' ? null : accentsFor(text);
  return type.fit(text, { width, max: size, min: minSize, style, gap, maxLines, accent });
}

function flow(type, groups, width, size, { labels = false, steps = false, title = size + 6, gap = 1.46 } = {}) {
  const items = groups.map(text => {
    const [label, detail] = labels ? groupLabel(text, steps) : ['', text];
    const head = label ? planText(type, label, width, title, 'label', 1.23) : null;
    const body = planText(type, detail, width, size, 'body', gap);
    if (!body || (label && !head)) return null;
    return { head, body, height: (head ? head.height + 8 : 0) + body.height };
  });
  return items.every(Boolean) ? items : null;
}

function paintFlow(type, item, x, y, color = T.paper) {
  if (item.head) {
    type.paint(item.head, x, y, T.ivory);
    y += item.head.height + 8;
  }
  type.paint(item.body, x, y, color);
}

function section(c, type, text, y, heightLimit, mode) {
  if (!text) return y;
  const accent = mode === 'intro' ? null : accentsFor(text);
  const plan = type.fit(text, { width: WIDTH - 100, max: mode === 'intro' ? 42 : 54, min: 32, maxHeight: heightLimit, style: mode === 'intro' ? 'label' : 'title', gap: 1.26, accent });
  if (!plan) return null;
  if (mode === 'intro') {
    const w = Math.min(WIDTH, Math.max(330, Math.max(...plan.rows.map(row => row.width)) + 110));
    const h = plan.height + 25;
    c.beginPath();
    c.moveTo(L + 24, y); c.lineTo(L + w, y); c.lineTo(L + w - 29, y + h); c.lineTo(L, y + h); c.closePath();
    c.fillStyle = linear(c, L, y, L + w, y, T.bannerStops);
    c.fill();
    line(c, L + 19, y, L + w - 20, y, linear(c, L, y, L + w, y, [[0, T.gold], [1, T.gold + '00']]), 1.4);
    type.paint(plan, L + 43, y + 10, T.ivory);
    return y + h;
  }
  line(c, L + 4, y + plan.height - 1, L + 18, y + 1, T.gold, 4);
  type.paint(plan, L + 47, y, T.ivory);
  return y + plan.height;
}

function coverFocalArt(c, x, y, radius) {
  c.save();
  c.translate(x, y);

  if (T.ornament === 'apple') {
    // Apple Bento Multi-Tile Mini-Cluster: Activity Rings + Pill Bars + SF Spark Tile
    const s = radius * 0.96;
    glass(c, -s, -s * 0.88, s * 1.94, s * 1.76, false);

    // 3 Concentric Apple Activity Rings inside top-center of Bento card
    const ringCx = -s * 0.14;
    const ringCy = -s * 0.18;
    const rings = [
      { r: s * 0.48, sweep: 0.78, color: APPLE_CHART_PALETTE[0] },
      { r: s * 0.34, sweep: 0.64, color: APPLE_CHART_PALETTE[1] },
      { r: s * 0.20, sweep: 0.84, color: APPLE_CHART_PALETTE[2] },
    ];
    for (const rg of rings) {
      c.save();
      c.lineWidth = 11;
      c.lineCap = 'round';
      c.beginPath();
      c.arc(ringCx, ringCy, rg.r, 0, Math.PI * 2);
      c.strokeStyle = T.dark ? 'rgba(255,255,255,0.09)' : '#EAEAEF';
      c.stroke();
      c.beginPath();
      c.arc(ringCx, ringCy, rg.r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * rg.sweep);
      c.strokeStyle = rg.color;
      c.stroke();
      c.restore();
    }

    // Overlapping floating mini pill-bar tile (top-right)
    const mbW = s * 0.86, mbH = s * 0.66;
    const mbX = s * 0.28, mbY = -s * 1.02;
    glass(c, mbX, mbY, mbW, mbH, true);
    [0.42, 0.72, 0.92].forEach((frac, i) => {
      const by = mbY + 24 + i * 24;
      c.save();
      c.beginPath();
      c.roundRect(mbX + 20, by, mbW - 40, 10, 5);
      c.fillStyle = T.dark ? 'rgba(255,255,255,0.09)' : '#E5E5EA';
      c.fill();
      c.beginPath();
      c.roundRect(mbX + 20, by, Math.round((mbW - 40) * frac), 10, 5);
      c.fillStyle = APPLE_CHART_PALETTE[i];
      c.fill();
      c.restore();
    });

    // Bottom horizontal Bento status capsule + SF-Symbol badge
    const capY = s * 0.44;
    drawAppleIconBadge(c, 'spark', -s + 26, capY, 44, true);
    c.save();
    c.beginPath();
    c.roundRect(-s + 84, capY + 10, s * 1.24, 9, 4.5);
    c.fillStyle = T.gold + 'C8';
    c.fill();
    c.beginPath();
    c.roundRect(-s + 84, capY + 28, s * 0.82, 8, 4);
    c.fillStyle = T.dark ? 'rgba(255,255,255,0.16)' : '#D2D2D7';
    c.fill();
    c.restore();
    c.restore();
    return;
  }

  if (T.id === 'swiss-grid') {
    // Swiss Modernist geometric column bars & crosshair grid
    const s = radius * 0.92;
    c.strokeStyle = '#111317';
    c.lineWidth = 2.2;
    c.strokeRect(-s, -s, s * 2, s * 2);
    line(c, 0, -s, 0, s, '#11131744', 1.4);
    line(c, -s, 0, s, 0, '#11131744', 1.4);
    c.fillStyle = '#111317';
    c.fillRect(-s + 22, 18, 42, s - 38);
    c.fillRect(-20, -48, 42, s + 28);
    c.fillStyle = T.gold;
    c.fillRect(42, -s + 36, 44, s * 2 - 56);
    c.restore();
    return;
  }

  if (T.id === 'klein-gallery') {
    // Contemporary Art Museum solid Klein Blue block + Mondrian proportion lines
    const s = radius * 0.94;
    c.fillStyle = T.gold;
    c.fillRect(-s, -s, s * 1.15, s * 1.15);
    c.strokeStyle = '#0F172A';
    c.lineWidth = 2.2;
    c.strokeRect(-s, -s, s * 2, s * 2);
    line(c, s * 0.15, -s, s * 0.15, s, '#0F172A', 2);
    line(c, -s, s * 0.15, s, s * 0.15, '#0F172A', 2);
    line(c, s * 0.56, s * 0.15, s * 0.56, s, '#0F172A', 1.5);
    c.restore();
    return;
  }

  if (T.id === 'slate-bauhaus') {
    // Bauhaus Industrial Node Circuit (solid orange circle + square + orthogonal arrows)
    const s = radius * 0.9;
    c.strokeStyle = '#9BA8BD66';
    c.lineWidth = 1.8;
    c.strokeRect(-s, -s, s * 2, s * 2);
    line(c, -s + 38, -s + 46, s - 38, -s + 46, T.gold, 3);
    line(c, 0, -s + 46, 0, s - 46, T.gold, 3);
    line(c, -s + 38, s - 46, s - 38, s - 46, T.gold, 3);
    dot(c, 0, -s + 46, 26, T.gold);
    c.fillStyle = T.gold;
    c.fillRect(-28, s - 74, 56, 56);
    c.fillStyle = '#262E3B';
    c.fillRect(-s + 16, -20, 44, 44);
    c.fillRect(s - 60, -20, 44, 44);
    c.restore();
    return;
  }

  if (T.id === 'ft-salmon' || T.id === 'monocle-olive') {
    // Broadsheet Analytical Column & Trend Emblem
    const s = radius * 0.92;
    c.strokeStyle = T.id === 'ft-salmon' ? '#201815AA' : T.gold;
    c.lineWidth = 2.2;
    c.strokeRect(-s, -s, s * 2, s * 2);
    line(c, -s, -s + 36, s, -s + 36, T.divider, 1.4);
    const barHeights = [0.36, 0.58, 0.48, 0.84];
    barHeights.forEach((bh, idx) => {
      const bw = 32;
      const bx = -s + 30 + idx * 48;
      const h = (s * 1.35) * bh;
      c.fillStyle = idx === 3 ? T.gold : (T.dark ? '#F5EFE244' : '#20181533');
      c.fillRect(bx, s - 28 - h, bw, h);
    });
    c.restore();
    return;
  }

  if (T.id === 'celadon-ink') {
    // Poetic Song-dynasty layered ink-wash distant hills & red seal
    const s = radius * 0.96;
    c.beginPath();
    c.arc(0, 0, s, 0, Math.PI * 2);
    c.fillStyle = '#DCE8E288';
    c.fill();
    c.strokeStyle = '#16242055';
    c.lineWidth = 1.6;
    c.stroke();
    c.save();
    c.clip();
    c.beginPath();
    c.moveTo(-s, 36);
    c.quadraticCurveTo(-s * 0.45, -48, 12, 16);
    c.quadraticCurveTo(s * 0.55, -62, s, 28);
    c.lineTo(s, s); c.lineTo(-s, s); c.closePath();
    c.fillStyle = '#3B6E5C36';
    c.fill();
    c.beginPath();
    c.moveTo(-s, 68);
    c.quadraticCurveTo(-s * 0.2, 8, s * 0.35, 52);
    c.quadraticCurveTo(s * 0.72, 18, s, 60);
    c.lineTo(s, s); c.lineTo(-s, s); c.closePath();
    c.fillStyle = '#16242048';
    c.fill();
    c.restore();
    c.fillStyle = T.gold;
    c.fillRect(s * 0.38, -s * 0.58, 34, 34);
    c.restore();
    return;
  }

  if (T.id === 'kyoto-washi') {
    // Japanese Craft Geometric Proportion Diagram (Circle in Square + Triangle)
    const s = radius * 0.88;
    c.strokeStyle = T.gold;
    c.lineWidth = 1.8;
    c.strokeRect(-s, -s, s * 2, s * 2);
    c.beginPath(); c.arc(0, 0, s, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(0, -s); c.lineTo(s * 0.86, s * 0.65); c.lineTo(-s * 0.86, s * 0.65); c.closePath(); c.stroke();
    line(c, 0, -s, 0, s, T.gold + '77', 1.2);
    line(c, -s, 0, s, 0, T.gold + '77', 1.2);
    c.restore();
    return;
  }

  if (T.id === 'ivory-champagne') {
    // Quiet-Luxury Golden-Ratio Fibonacci Spiral Box
    const s = radius * 0.9;
    c.strokeStyle = T.gold;
    c.lineWidth = 1.8;
    c.strokeRect(-s, -s, s * 2, s * 2);
    line(c, s * 0.24, -s, s * 0.24, s, T.gold + '88', 1.2);
    line(c, s * 0.24, s * 0.12, s, s * 0.12, T.gold + '88', 1.2);
    c.beginPath();
    c.arc(s * 0.24, s, s * 1.24, Math.PI, Math.PI * 1.5);
    c.strokeStyle = T.gold;
    c.lineWidth = 2.2;
    c.stroke();
    c.beginPath();
    c.arc(s * 0.24, s * 0.12, s * 0.76, Math.PI * 1.5, Math.PI * 2);
    c.stroke();
    c.restore();
    return;
  }

  if (T.id === 'kinfolk-linen' || T.id === 'matcha-studio') {
    // Botanical Olive / Leaf Stem Line Art
    c.strokeStyle = T.gold;
    c.lineWidth = 2.2;
    c.beginPath();
    c.moveTo(-42, radius * 0.82);
    c.quadraticCurveTo(-8, 0, 44, -radius * 0.78);
    c.stroke();
    const leaves = [[-24, 56, -0.7], [4, 24, 0.65], [-10, -18, -0.6], [22, -48, 0.6], [8, -86, -0.5]];
    leaves.forEach(([lx, ly, rot]) => {
      c.save();
      c.translate(lx, ly);
      c.rotate(rot);
      c.beginPath();
      c.ellipse(0, 0, 32, 12, 0, 0, Math.PI * 2);
      c.fillStyle = T.gold + '20';
      c.fill();
      c.strokeStyle = T.gold;
      c.lineWidth = 1.8;
      c.stroke();
      c.restore();
    });
    c.restore();
    return;
  }

  if (T.id === 'bordeaux-velvet') {
    // Art-Deco Rose-Gold Diamond Facet Medallion
    const s = radius * 0.88;
    c.strokeStyle = T.gold;
    c.lineWidth = 2;
    c.strokeRect(-s * 0.72, -s * 0.72, s * 1.44, s * 1.44);
    c.rotate(Math.PI / 4);
    c.strokeRect(-s * 0.72, -s * 0.72, s * 1.44, s * 1.44);
    dot(c, 0, 0, 8, T.gold);
    c.restore();
    return;
  }

  // Default / Obsidian-Gold / Cobalt-Neon / Plum-Noir: Tilted Metallic Orbital Gyroscope
  c.rotate(-.35);
  const rim = T.dark
    ? linear(c, -radius, -radius, radius, radius, [[0, '#30231A'], [.22, T.mutedMark], [.42, T.ivory], [.58, T.gold], [.87, '#402A1C'], [1, '#181515']])
    : linear(c, -radius, -radius, radius, radius, [[0, T.divider], [.35, T.gold], [.7, T.mutedMark], [1, T.divider]]);
  c.beginPath();
  c.ellipse(0, 0, radius, radius * .7, 0, 0, 2 * Math.PI);
  if (T.dark) {
    c.fillStyle = radial(c, -radius * .7, -radius * .55, 0, 0, radius * 1.12, [[0, T.gold + '66'], [.25, '#372B23'], [.69, '#1D1B18'], [1, '#100F0F']]);
  } else {
    c.fillStyle = radial(c, -radius * .5, -radius * .4, 0, 0, radius * 1.1, [[0, T.gold + '24'], [.55, T.mutedMark + '12'], [1, T.gold + '05']]);
  }
  c.fill();
  c.lineWidth = 1.5;
  c.strokeStyle = rim;
  if (T.dark) { c.shadowColor = T.shadowHot; c.shadowBlur = 23; }
  c.stroke();
  c.shadowBlur = 0;
  for (const ratio of [.81, .58, .33]) {
    c.beginPath();
    c.ellipse(0, 0, radius * ratio, radius * ratio * .7, 0, -.09, Math.PI * 1.74);
    c.strokeStyle = rim;
    c.lineWidth = ratio === .81 ? 3 : 1.15;
    c.stroke();
  }
  const a = -.99;
  const dx = Math.cos(a) * radius * .81, dy = Math.sin(a) * radius * .81 * .7;
  line(c, 0, 0, dx, dy, T.gold, 1.2);
  dot(c, dx, dy, 6, T.gold);
  dot(c, 0, 0, 5, T.mutedMark);
  c.restore();
}

function coverLayout(c, type, groups, y, bottom, { alignCenter = false, showDecor = true } = {}) {
  const compact = groups.length < 6;
  const fullCenter = alignCenter || !showDecor;
  const col = fullCenter ? WIDTH - 35 : 685, panelX = L, panelW = fullCenter ? WIDTH : col + 35;
  if (compact) {
    for (let size = 61; size >= 36; size -= 3) {
      const textWidth = alignCenter ? panelW - 128 : col - 69;
      const items = flow(type, groups, textWidth, size, { labels: !alignCenter, title: size + 4, gap: 1.35 });
      if (!items) continue;
      const pad = groups.length === 1 ? 56 : 34;
      const rowHeights = items.map(item => Math.max(item.height + pad * 2, 108));
      const panelH = rowHeights.reduce((sum, value) => sum + value, 0);
      if (y + panelH > bottom || panelH > 800) continue;
      const top = y + Math.min(144, Math.max(16, (bottom - y - panelH) * .35));
      if (!fullCenter) {
        const dialY = top + panelH * .53 + 38;
        coverFocalArt(c, 1008, Math.min(dialY, bottom - 160), 186);
        line(c, L + 692, dialY - 8, 880, dialY - 8, T.divider, 1.6);
        dot(c, 880, dialY - 8, 4, T.gold);
      }
      glass(c, panelX, top, panelW, panelH, true);
      let rowY = top;
      items.forEach((item, index) => {
        const middle = rowY + rowHeights[index] / 2;
        if (alignCenter) {
          type.paint(item.body, L + 64, middle - item.height / 2, T.ivory, textWidth);
          if (index < items.length - 1) line(c, L + 120, rowY + rowHeights[index], R - 120, rowY + rowHeights[index], T.divider);
        } else {
          mark(c, L + 40, middle, index ? 'circle' : 'diamond', index ? T.mutedMark : T.gold);
          paintFlow(type, item, L + 78, middle - item.height / 2, T.ivory);
          if (index < items.length - 1) line(c, L + 79, rowY + rowHeights[index], L + panelW - 28, rowY + rowHeights[index], T.divider);
        }
        rowY += rowHeights[index];
      });
      return true;
    }
  }
  return readingLayout(c, type, groups, y, bottom, false, alignCenter);
}

function timelineHorizontal(c, type, groups, y, bottom) {
  if (groups.length < 2 || groups.length > 4) return false;
  const cell = WIDTH / groups.length;
  const labeled = groups.map(text => groupLabel(text, true));
  const allLabels = labeled.every(([label]) => label);
  for (let size = 44; size >= 34; size -= 2) {
    const plans = labeled.map(([label, rest], index) => ({
      label: allLabels ? planText(type, label, cell - 43, Math.min(48, size + 8), 'label', 1.24, 1) : null,
      body: planText(type, allLabels ? rest : groups[index], cell - 38, size, 'body', 1.4, 7),
    }));
    if (plans.some(item => !item.body || (allLabels && !item.label))) continue;
    const span = Math.max(...plans.map(item => item.body.height));
    const height = span + 195;
    if (height > bottom - y) continue;
    const top = y + Math.min(146, Math.max(0, (bottom - y - height) * .39));
    if (allLabels) {
      glass(c, L, top, WIDTH, 85, true);
      c.save();
      c.beginPath(); c.roundRect(L + 2, top + 2, WIDTH - 4, 81, 18); c.clip();
      for (let i = 0; i < plans.length; i++) {
        const left = L + i * cell;
        c.beginPath();
        c.moveTo(left - 12, top); c.lineTo(left + cell - 14, top);
        c.lineTo(left + cell + 6, top + 42); c.lineTo(left + cell - 14, top + 85);
        c.lineTo(left - 12, top + 85); c.lineTo(left + 7, top + 42); c.closePath();
        c.fillStyle = linear(c, left, top, left + cell, top + 85, [[0, i ? T.mutedMark + '38' : T.gold + '55'], [1, i ? T.mutedMark + '18' : T.gold + '28']]);
        c.fill();
        c.strokeStyle = T.divider; c.lineWidth = 1.3; c.stroke();
      }
      c.restore();
    } else {
      const rail = linear(c, L, top, R, top, T.ruleStops);
      line(c, L + 19, top + 44, R - 14, top + 44, rail, 2.1);
    }
    plans.forEach((item, index) => {
      const x = L + index * cell, center = x + cell / 2;
      if (item.label) type.paint(item.label, x + 5, top + 14, T.ivory, cell - 10);
      else mark(c, center, top + 44, index ? 'circle' : 'diamond');
      line(c, center, top + (allLabels ? 86 : 56), center, top + 119, T.gold, 1.25);
      dot(c, center, top + 119, 4, T.gold);
      if (index) line(c, x, top + 147, x, top + 157 + span, T.divider);
      type.paint(item.body, x + 19, top + 150);
      rule(c, x + 19, top + 167 + span, cell - 38);
    });
    return true;
  }
  return false;
}

function timelineVertical(c, type, groups, y, bottom) {
  if (groups.length < 2) return false;
  for (let size = 48; size >= 32; size -= 2) {
    const items = flow(type, groups, WIDTH - 180, size, { labels: true, steps: true, title: size + 6 });
    if (!items) continue;
    const heights = items.map(item => Math.max(107, item.height + 49));
    const span = heights.reduce((sum, value) => sum + value, 0);
    if (y + span > bottom) continue;
    let top = y + Math.min(120, (bottom - y - span) * .36);
    const start = top + 38, end = top + span - heights.at(-1) + 38;
    line(c, L + 30, start, L + 30, end, T.gold, 1.8);
    items.forEach((item, index) => {
      mark(c, L + 30, top + 38, index ? 'circle' : 'diamond');
      line(c, L + 44, top + 38, L + 87, top + 38, T.divider, 1.3);
      if (!index || index === items.length - 1) glass(c, L + 88, top, WIDTH - 88, heights[index] - 13, !index);
      else rule(c, L + 88, top + heights[index] - 4, WIDTH - 88);
      paintFlow(type, item, L + 121, top + 16);
      top += heights[index];
    });
    return true;
  }
  return false;
}

function comparisonLayout(c, type, groups, y, bottom) {
  if (groups.length === 2) {
    const gap = 55, col = (WIDTH - gap) / 2;
    for (let size = 56; size >= 33; size -= 2) {
      const items = flow(type, groups, col - 73, size, { labels: true, title: size + 7 });
      if (!items) continue;
      const h = Math.max(348, ...items.map(item => item.height + 126));
      if (h > bottom - y) continue;
      const top = y + Math.min(155, (bottom - y - h) * .39), middle = L + WIDTH / 2;
      line(c, middle, top - 38, middle, top + h + 36, T.divider);
      mark(c, middle, top + h / 2, 'diamond');
      items.forEach((item, index) => {
        const x = L + index * (col + gap);
        glass(c, x, top, col, h, !index);
        rule(c, x + 36, top + 44, col - 72);
        paintFlow(type, item, x + 36, top + 70);
      });
      return true;
    }
  }
  if (groups.length < 2) return false;
  const labels = groups.map(text => groupLabel(text));
  const aligned = labels.every(([label]) => label);
  const axis = 384;
  for (let size = 48; size >= 32; size -= 2) {
    const items = labels.map(([label, rest], index) => ({
      head: aligned ? planText(type, label, axis - 48, size + 7, 'label', 1.23) : null,
      body: planText(type, aligned ? rest : groups[index], aligned ? WIDTH - axis - 64 : WIDTH - 106, size),
    }));
    if (items.some(item => !item.body || (aligned && !item.head))) continue;
    const heights = items.map(item => Math.max(117, Math.max(item.head?.height || 0, item.body.height) + 49));
    const h = heights.reduce((sum, value) => sum + value, 0) + 26;
    if (y + h > bottom) continue;
    const top = y + Math.min(123, (bottom - y - h) * .40);
    glass(c, L, top, WIDTH, h);
    let rowY = top + 13;
    if (aligned) line(c, L + axis, top + 15, L + axis, top + h - 15, T.divider);
    items.forEach((item, index) => {
      const middle = rowY + heights[index] / 2;
      if (item.head) type.paint(item.head, L + 37, middle - item.head.height / 2, T.ivory);
      else mark(c, L + 36, middle, 'diamond', T.mutedMark);
      type.paint(item.body, L + (aligned ? axis + 28 : 70), middle - item.body.height / 2);
      if (index < items.length - 1) line(c, L + 18, rowY + heights[index], R - 18, rowY + heights[index], T.divider);
      rowY += heights[index];
    });
    return true;
  }
  return false;
}

function checklistLayout(c, type, groups, y, bottom) {
  if (groups.length < 2) return false;
  for (let size = 53; size >= 33; size -= 2) {
    const items = flow(type, groups, WIDTH - 163, size, { labels: true, title: size + 5 });
    if (!items) continue;
    const split = groups.length >= 3 && (items[0].height > size * 1.8 || groups.length === 3);
    const heights = items.map((item, i) => Math.max(split && !i ? 160 : 94, item.height + (split && !i ? 77 : 39)));
    const span = heights.reduce((sum, value) => sum + value, 0) + (split ? 31 : 20);
    if (y + span > bottom) continue;
    const top = y + Math.min(142, (bottom - y - span) * .39);
    if (split) {
      glass(c, L, top, WIDTH, heights[0], true);
      if (T.ornament === 'apple') drawAppleIconBadge(c, groups[0], L + 26, top + Math.round((heights[0] - 42) / 2), 42, true);
      else mark(c, L + 42, top + heights[0] / 2, 'check');
      paintFlow(type, items[0], L + (T.ornament === 'apple' ? 86 : 82), top + (heights[0] - items[0].height) / 2, T.ivory);
    }
    const first = split ? 1 : 0;
    let rowY = split ? top + heights[0] + 31 : top + 10;
    const blockTop = rowY - 10;
    glass(c, L + (split ? 27 : 0), blockTop, WIDTH - (split ? 27 : 0), top + span - blockTop, !split);
    items.slice(first).forEach((item, index) => {
      const h = heights[first + index], middle = rowY + h / 2;
      if (T.ornament === 'apple') drawAppleIconBadge(c, groups[first + index], L + 34, Math.round(middle - 19), 38, !split && index === 0);
      else mark(c, L + 53, middle, 'check', split ? T.mutedMark : T.gold);
      paintFlow(type, item, L + 91, middle - item.height / 2);
      if (first + index < items.length - 1) line(c, L + 91, rowY + h, R - 27, rowY + h, T.divider);
      rowY += h;
    });
    return true;
  }
  return false;
}

function quoteLayout(c, type, groups, y, bottom) {
  if (groups.length < 2 || !/^[“「『"]/u.test(groups[0])) return false;
  const [quote, ...notes] = groups;
  for (let size = 54; size >= 35; size -= 2) {
    const excerpt = planText(type, quote, WIDTH - 132, size, 'body', 1.46);
    const annotations = notes.map(text => planText(type, text, WIDTH - 155, size - 3));
    if (!excerpt || !annotations.every(Boolean)) continue;
    const well = Math.max(230, excerpt.height + 113);
    const notesHeight = annotations.reduce((total, plan) => total + plan.height + 19, 0);
    const height = well + 62 + notesHeight;
    if (y + height > bottom) continue;
    const top = y + Math.min(136, (bottom - y - height) * .37);
    glass(c, L, top, WIDTH, well, true);
    rule(c, L + 53, top + 38, WIDTH - 106);
    type.paint(excerpt, L + 59, top + (well - excerpt.height) / 2, T.ivory);
    const annotationY = top + well + 62;
    line(c, L + 24, top + well, L + 24, annotationY + notesHeight - 11, T.divider, 1.5);
    mark(c, L + 24, annotationY + 19);
    let cursor = annotationY;
    for (const plan of annotations) {
      type.paint(plan, L + 66, cursor);
      cursor += plan.height + 19;
    }
    return true;
  }
  return false;
}

function parseTableRows(rawCopy, groups) {
  const rawLines = String(rawCopy || '')
    .split(/\r?\n/u)
    .map(s => s.trim())
    .filter(s => s && !/^\|?\s*:?-{2,}:?\s*(?:[|｜]\s*:?-{2,}:?\s*)+\|?$/.test(s));
  const source = rawLines.length >= 2 ? rawLines : groups;
  const rows = source.map(rawLine => {
    if (/[|｜]/.test(rawLine)) {
      const parts = rawLine.split(/[|｜]/).map(s => s.trim()).filter(Boolean);
      if (parts.length >= 2) return parts.slice(0, 4);
    }
    const colon = rawLine.search(/[：:]/u);
    if (colon > 0 && colon < rawLine.length - 1 && colon <= 20) {
      const key = rawLine.slice(0, colon).trim();
      const rest = rawLine.slice(colon + 1).trim();
      const vs = rest.split(/\s*(?:vs\.?|VS\.?|／)\s*/u).map(s => s.trim()).filter(Boolean);
      if (vs.length >= 2) return [key, vs[0], vs.slice(1).join(' / ')];
      return [key, rest];
    }
    const vsOnly = rawLine.split(/\s+(?:vs\.?|VS\.?)\s+/u).map(s => s.trim()).filter(Boolean);
    if (vsOnly.length >= 2) return vsOnly.slice(0, 3);
    return [rawLine];
  });
  const maxCols = Math.min(4, Math.max(0, ...rows.map(r => r.length)));
  if (maxCols < 2 || rows.length < 2) return null;
  const normalized = rows.slice(0, 8).map(r => {
    if (r.length === maxCols) return r;
    if (r.length > maxCols) return [...r.slice(0, maxCols - 1), r.slice(maxCols - 1).join(' · ')];
    return [...r, ...Array(maxCols - r.length).fill('—')];
  });
  const firstRow = normalized[0];
  const hasHeader = normalized.length >= 3 && (
    firstRow.every(cell => graphemes(parseMarkedText(cell).plain).length <= 10)
    || /维度|项目|对比|方案|类型|适合|特点|指标|版本/.test(firstRow[0])
  );
  return { colCount: maxCols, hasHeader, rows: normalized };
}

function tableLayout(c, type, rawCopy, groups, y, bottom) {
  const spec = parseTableRows(rawCopy, groups);
  if (!spec) return false;
  const { colCount, hasHeader, rows } = spec;
  const avgCol0 = rows.reduce((s, r) => s + graphemes(parseMarkedText(r[0]).plain).length, 0) / rows.length;
  const fractions = colCount === 4 ? [0.21, 0.26, 0.27, 0.26] : colCount === 3 ? [0.25, 0.375, 0.375] : avgCol0 <= 8 ? [0.31, 0.69] : [0.44, 0.56];
  const colWidths = fractions.map(f => Math.round(WIDTH * f));
  colWidths[colCount - 1] = WIDTH - colWidths.slice(0, colCount - 1).reduce((a, b) => a + b, 0);
  const colXs = [];
  for (let ci = 0, cx = L; ci < colCount; ci++) { colXs.push(cx); cx += colWidths[ci]; }

  const padX = 28, padY = 26;
  for (let size = 38; size >= 24; size -= 2) {
    const measured = rows.map((row, ri) => {
      const isHead = hasHeader && ri === 0;
      const cells = row.map((cell, ci) => {
        const cellSize = isHead ? Math.min(34, size) : ci === 0 ? size : Math.max(22, size - 2);
        const style = (isHead || ci === 0) ? 'label' : 'body';
        return type.fit(cell, { width: Math.max(110, colWidths[ci] - padX * 2 - (isHead && ci === 0 ? 14 : 0)), max: cellSize, min: cellSize, style, gap: 1.36, accent: null });
      });
      if (!cells.every(Boolean)) return null;
      const h = Math.max(isHead ? 82 : 94, Math.max(...cells.map(p => p.height)) + padY * 2);
      return { isHead, cells, h };
    });
    if (!measured.every(Boolean)) continue;
    const totalH = measured.reduce((s, r) => s + r.h, 0);
    if (y + totalH > bottom) continue;

    const top = y + Math.min(130, Math.max(8, (bottom - y - totalH) * 0.36));
    const radius = (T.ornament === 'swiss' || T.ornament === 'klein') ? 8 : T.ornament === 'botanical' ? 24 : 20;
    glass(c, L, top, WIDTH, totalH, true);

    c.save();
    c.beginPath();
    c.roundRect(L + 1.5, top + 1.5, WIDTH - 3, totalH - 3, Math.max(4, radius - 1));
    c.clip();
    let rowY = top;
    measured.forEach((row, ri) => {
      if (row.isHead) {
        c.fillStyle = T.dark ? T.gold + '26' : T.gold + '18';
        c.fillRect(L, rowY, WIDTH, row.h);
      } else if ((ri - (hasHeader ? 1 : 0)) % 2 === 1) {
        c.fillStyle = T.dark ? '#FFFFFF08' : '#00000006';
        c.fillRect(L, rowY, WIDTH, row.h);
      }
      if (colCount === 3 && !row.isHead) {
        c.fillStyle = T.dark ? T.gold + '0E' : T.gold + '0A';
        c.fillRect(colXs[2], rowY, colWidths[2], row.h);
      }
      rowY += row.h;
    });
    c.restore();

    for (let ci = 1; ci < colCount; ci++) {
      line(c, colXs[ci], top + 14, colXs[ci], top + totalH - 14, T.divider, 1.2);
    }

    rowY = top;
    measured.forEach((row, ri) => {
      if (ri > 0) {
        const isUnderHead = hasHeader && ri === 1;
        line(c, L + 16, rowY, R - 16, rowY, isUnderHead ? T.gold + '99' : T.divider, isUnderHead ? 1.8 : 1.15);
      }
      row.cells.forEach((plan, ci) => {
        const cellTop = rowY + (row.h - plan.height) / 2;
        const color = row.isHead
          ? (ci === colCount - 1 && colCount === 3 ? T.gold : T.ivory)
          : ci === 0 ? T.ivory : (colCount === 3 && ci === 2 ? T.ivory : T.paper);
        if (row.isHead && ci === 0) dot(c, colXs[0] + 24, rowY + row.h / 2, 4.5, T.gold);
        type.paint(plan, colXs[ci] + padX + (row.isHead && ci === 0 ? 14 : 0), cellTop, color);
      });
      rowY += row.h;
    });
    return true;
  }
  return false;
}

const STAT_TOKEN = /([0-9０-９]+(?:\.[0-9０-９]+)?\s*(?:%|％|倍|[xX]|步|天|分钟|小时|min|万|千|元|款|条|项|处|个|页|次|\+)?)/u;
function extractStatHero(heading, groups) {
  if (!groups.length) return null;
  const g0Plain = parseMarkedText(groups[0]).plain.trim();
  if (graphemes(g0Plain).length <= 10) {
    return { stat: g0Plain, caption: groups[1] || '', details: groups.slice(2) };
  }
  const [label, rest] = groupLabel(groups[0], false);
  const cleanLabel = parseMarkedText(label.replace(/[：:]$/u, '')).plain.trim();
  if (cleanLabel && graphemes(cleanLabel).length <= 10 && (/\d/.test(cleanLabel) || graphemes(cleanLabel).length <= 6)) {
    return { stat: cleanLabel, caption: rest, details: groups.slice(1) };
  }
  const fromCopy = g0Plain.match(STAT_TOKEN);
  if (fromCopy) return { stat: fromCopy[1].trim(), caption: groups[0], details: groups.slice(1) };
  const fromHead = parseMarkedText(heading).plain.match(STAT_TOKEN);
  if (fromHead) return { stat: fromHead[1].trim(), caption: groups[0], details: groups.slice(1) };
  return null;
}

function statHeroLayout(c, type, fonts, heading, groups, y, bottom, showDecor = true) {
  const hero = extractStatHero(heading, groups);
  if (!hero || !hero.stat) return false;
  const statTokens = hero.stat.split(/([0-9０-９.,%％+xX]+)/u).filter(Boolean);
  const measureStat = baseSize => {
    let totalW = 0;
    const parts = statTokens.map(tok => {
      const isNum = /^[0-9０-９.,%％+xX]+$/u.test(tok);
      const px = Math.round(baseSize * (isNum ? 1.06 : 0.62));
      const f = font(isNum ? fonts.number : fonts.song, px, 700, isNum);
      c.font = f;
      const w = c.measureText(tok).width;
      totalW += w;
      return { tok, f, px, w };
    });
    return { parts, totalW, height: Math.round(baseSize * 1.12) };
  };

  let statPlan = null;
  for (let s = 196; s >= 96; s -= 8) {
    const m = measureStat(s);
    if (m.totalW <= WIDTH - 140) { statPlan = m; break; }
  }
  if (!statPlan) return false;

  const captionPlan = hero.caption
    ? type.fit(hero.caption, { width: WIDTH - 148, max: 44, min: 28, maxHeight: 170, maxLines: 3, style: 'label', gap: 1.32 })
    : null;
  const heroInnerH = statPlan.height + (captionPlan ? captionPlan.height + 54 : 18);
  const heroH = Math.max(320, heroInnerH + 116);

  let detailItems = null, detailH = 0;
  const gapY = 30;
  if (hero.details.length) {
    for (let ds = 40; ds >= 26; ds -= 2) {
      const items = flow(type, hero.details.slice(0, 4), WIDTH - 148, ds, { labels: true, title: ds + 4, gap: 1.4 });
      if (!items) continue;
      const rowPads = 32;
      const total = items.reduce((sum, it) => sum + Math.max(66, it.height + rowPads), 0) + 34;
      if (y + heroH + gapY + total <= bottom) { detailItems = items; detailH = total; break; }
    }
    if (!detailItems) return false;
  }

  const totalH = heroH + (detailItems ? gapY + detailH : 0);
  if (y + totalH > bottom) return false;
  const top = y + Math.min(126, Math.max(10, (bottom - y - totalH) * 0.36));

  glass(c, L, top, WIDTH, heroH, true);
  // Subtle luminous radial aura behind the monumental figure
  const cx = L + WIDTH / 2;
  const numCenterY = top + (captionPlan ? 60 + statPlan.height * 0.5 : heroH * 0.5);
  c.save();
  c.fillStyle = radial(c, cx, numCenterY, cx, numCenterY, 340, [[0, T.gold + (T.dark ? '30' : '1E')], [.55, T.gold + '0A'], [1, T.gold + '00']]);
  c.fillRect(L + 20, top + 16, WIDTH - 40, heroH - 32);
  if (showDecor) {
    const tick = 22;
    line(c, L + 34, top + 34, L + 34 + tick, top + 34, T.gold + '88', 2);
    line(c, L + 34, top + 34, L + 34, top + 34 + tick, T.gold + '88', 2);
    line(c, R - 34, top + heroH - 34, R - 34 - tick, top + heroH - 34, T.gold + '88', 2);
    line(c, R - 34, top + heroH - 34, R - 34, top + heroH - 34 - tick, T.gold + '88', 2);
  }
  c.restore();

  const blockStartY = top + (heroH - heroInnerH) / 2;
  const statBaseline = blockStartY + statPlan.height * 0.84;
  let drawX = cx - statPlan.totalW / 2;
  c.textBaseline = 'alphabetic';
  for (const part of statPlan.parts) {
    c.font = part.f;
    c.fillStyle = linear(c, drawX, statBaseline - part.px, drawX, statBaseline + 8, T.accentStops);
    c.fillText(part.tok, drawX, statBaseline);
    drawX += part.w;
  }

  if (captionPlan) {
    const divY = blockStartY + statPlan.height + 24;
    line(c, cx - 72, divY, cx + 72, divY, T.gold, 2.6);
    type.paint(captionPlan, L + 74, divY + 26, T.ivory, WIDTH - 148);
  }

  if (detailItems) {
    const dTop = top + heroH + gapY;
    glass(c, L, dTop, WIDTH, detailH, false);
    let cursor = dTop + 17;
    detailItems.forEach((item, idx) => {
      const rh = Math.max(66, item.height + 32);
      const mid = cursor + rh / 2;
      mark(c, L + 48, mid, idx ? 'circle' : 'diamond', idx ? T.mutedMark : T.gold);
      paintFlow(type, item, L + 86, mid - item.height / 2, T.paper);
      if (idx < detailItems.length - 1) line(c, L + 86, cursor + rh, R - 34, cursor + rh, T.divider);
      cursor += rh;
    });
  }
  return true;
}

function readingLayout(c, type, groups, y, bottom, ornamental = true, alignCenter = false) {
  const inset = ornamental ? 83 : 51;
  const textW = WIDTH - inset * 2 - 15;
  const padChrome = ornamental ? 143 : 106;
  const drawPlans = plans => {
    const gap = 22;
    const span = plans.reduce((sum, value) => sum + value.height, 0) + (plans.length - 1) * gap;
    const h = Math.min(bottom - y, Math.max(292, span + padChrome));
    const top = y + Math.max(0, Math.min(139, (bottom - y - h) * .39));
    glass(c, L, top, WIDTH, h, true);
    rule(c, L + inset, top + 40, WIDTH - inset * 2);
    if (ornamental) {
      line(c, L + 32, top + 77, L + 32, top + h - 57, T.divider, 1.5);
      mark(c, L + 32, top + 79, 'diamond');
      line(c, R - 61, top + h - 29, R - 31, top + h - 29, T.mutedMark, 1.3);
      line(c, R - 31, top + h - 29, R - 31, top + h - 57, T.mutedMark, 1.3);
    }
    let at = top + Math.max(54, (h - span) / 2);
    const clipRect = { x: L + inset - 4, y: top + 44, w: textW + 8, h: Math.max(80, h - 76) };
    plans.forEach(plan => { type.paint(plan, L + inset, at, T.ivory, alignCenter ? textW : null, clipRect); at += plan.height + gap; });
  };
  for (let size = 59; size >= 22; size -= 2) {
    const plans = groups.map(text => planText(type, text, textW, size, groups.length === 1 ? 'label' : 'body', 1.46));
    if (!plans.every(Boolean)) continue;
    const gap = 22;
    const span = plans.reduce((sum, value) => sum + value.height, 0) + (plans.length - 1) * gap;
    const h = Math.max(292, span + padChrome);
    if (h > bottom - y) continue;
    drawPlans(plans);
    return true;
  }
  const combined = type.fitSafe(groups.join('\n\n'), {
    width: textW,
    max: 24,
    min: 15,
    maxHeight: Math.max(120, bottom - y - padChrome),
    style: 'body',
    gap: 1.42,
  });
  if (combined) {
    drawPlans([combined]);
    return true;
  }
  return false;
}

function mixHex(a, b, ratio) {
  const parse = hex => {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
    const n = m ? parseInt(m[1], 16) : 0;
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  const [r1, g1, b1] = parse(a), [r2, g2, b2] = parse(b);
  const clamp = v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return '#' + clamp(r1 + (r2 - r1) * ratio) + clamp(g1 + (g2 - g1) * ratio) + clamp(b1 + (b2 - b1) * ratio);
}

function deriveCustomTheme({ bg, ink, accent, dark }) {
  const bgLift = dark ? mixHex(bg, '#FFFFFF', 0.08) : mixHex(bg, '#000000', 0.05);
  const bgDeep = dark ? mixHex(bg, '#000000', 0.25) : mixHex(bg, '#000000', 0.09);
  const paper = mixHex(ink, bg, 0.14);
  const accentHi = mixHex(accent, '#FFFFFF', 0.28);
  const accentLo = mixHex(accent, '#000000', 0.22);
  const cardBg = dark ? mixHex(bg, '#FFFFFF', 0.06) : mixHex(bg, '#FFFFFF', 0.65);
  return {
    id: 'custom', dark, ornament: dark ? 'orbital' : 'frame',
    ivory: ink, paper, gold: accent,
    accentStops: [[0, accentHi], [.55, accent], [1, accentLo]],
    flourishStops: [[0, accentLo], [.4, accentHi], [1, accent]],
    ruleStops: [[0, accent], [.32, mixHex(accent, bg, 0.45)], [1, mixHex(ink, bg, 0.72) + '44']],
    bgStops: [[0, bgLift], [.35, bg], [1, bgDeep]],
    discTop: [[0, mixHex(bg, '#FFFFFF', 0.14)], [.3, bgLift], [1, bg]],
    discSide: [[0, mixHex(accent, bg, 0.68)], [.26, bgLift], [.7, bg], [1, bg + '00']],
    rimSide: [[0, accentHi], [.2, accent], [.55, accentLo + '48'], [1, bg + '00']],
    glowFoot: [[0, accent + '4D'], [.45, accentLo + '28'], [1, bg + '00']],
    discFoot: [[0, mixHex(accent, bg, 0.6)], [.2, bgLift], [.55, bg], [1, bgDeep]],
    rimFoot: [[0, accentLo + '00'], [.3, accent + '88'], [.62, accentHi], [1, accent]],
    shadowHot: accent + (dark ? '' : '38'),
    glassHotFill: dark
      ? [[0, accent + '42'], [.2, mixHex(accent, bg, 0.84) + 'F2'], [.65, bg + 'F5'], [1, mixHex(accent, bg, 0.78) + 'DC']]
      : [[0, '#FFFFFFFA'], [.55, cardBg + 'F4'], [1, mixHex(bg, '#FFFFFF', 0.35) + 'F0']],
    glassColdFill: dark
      ? [[0, mixHex(ink, bg, 0.76) + '55'], [.22, bgLift + 'EC'], [.6, bg + 'F5'], [1, bgDeep + 'F5']]
      : [[0, '#FFFFFFEA'], [.6, cardBg + 'E6'], [1, bg + 'E4']],
    glassHotStroke: [[0, accentHi], [.28, accent], [.68, mixHex(ink, bg, 0.55)], [1, accent]],
    glassColdStroke: [[0, mixHex(ink, bg, 0.52)], [.5, mixHex(ink, bg, 0.68)], [1, mixHex(ink, bg, 0.52)]],
    divider: mixHex(ink, bg, 0.65) + '66',
    mutedMark: mixHex(accent, ink, 0.3),
    bannerStops: dark
      ? [[0, accentLo], [.2, mixHex(accent, bg, 0.55)], [.75, bgLift], [1, bg + '11']]
      : [[0, mixHex(accent, bg, 0.8)], [.55, bgLift], [1, bg + '00']],
  };
}

function drawImageFitBox(c, image, ix, iy, iw, ih, { cover = false, radius = 18 } = {}) {
  c.save();
  c.beginPath();
  c.roundRect(ix, iy, iw, ih, radius);
  c.clip();
  c.fillStyle = T.dark ? '#0B0C0E' : '#F4F4F6';
  c.fillRect(ix, iy, iw, ih);
  const imgRatio = image.width / Math.max(1, image.height);
  const boxRatio = iw / Math.max(1, ih);
  const useCover = cover || Math.abs(imgRatio - boxRatio) < 0.28;
  let dw, dh, dx, dy;
  if (useCover) {
    if (imgRatio > boxRatio) { dh = ih; dw = ih * imgRatio; dx = ix - (dw - iw) / 2; dy = iy; }
    else { dw = iw; dh = iw / imgRatio; dx = ix; dy = iy - (dh - ih) / 2; }
  } else {
    if (imgRatio > boxRatio) { dw = iw; dh = iw / imgRatio; dx = ix; dy = iy + (ih - dh) / 2; }
    else { dh = ih; dw = ih * imgRatio; dx = ix + (iw - dw) / 2; dy = iy; }
  }
  c.drawImage(image, dx, dy, dw, dh);
  c.restore();
  return { dx, dy, dw, dh, ix, iy, iw, ih };
}

function drawFramedMedia(c, image, x, y, w, h, opts = {}) {
  glass(c, x, y, w, h, true);
  const pad = opts.pad ?? 18;
  const ix = x + pad, iy = y + pad, iw = w - pad * 2, ih = h - pad * 2;
  const rect = drawImageFitBox(c, image, ix, iy, iw, ih, { cover: opts.cover, radius: 18 });
  c.save();
  c.beginPath();
  c.roundRect(ix, iy, iw, ih, 18);
  c.strokeStyle = T.divider;
  c.lineWidth = 1.5;
  c.stroke();
  c.restore();
  return rect;
}

/** Realistic Phone bezel (for tall mobile screenshots) or macOS Window bezel (for wide screenshots). */
function drawDeviceFramedMedia(c, fonts, image, x, y, w, h, caption = '') {
  const imgRatio = image.width / Math.max(1, image.height);
  const isPhone = imgRatio < 0.85;
  if (isPhone) {
    const phoneH = Math.min(h - 12, Math.max(360, h - 16));
    const phoneW = Math.min(w - 24, Math.round(phoneH * Math.max(0.46, Math.min(0.62, imgRatio + 0.04))));
    const px = Math.round(x + (w - phoneW) / 2);
    const py = Math.round(y + (h - phoneH) / 2);
    c.save();
    c.shadowColor = T.dark ? 'rgba(0,0,0,0.62)' : 'rgba(15,23,42,0.22)';
    c.shadowBlur = 42;
    c.shadowOffsetY = 18;
    c.beginPath();
    c.roundRect(px, py, phoneW, phoneH, 42);
    c.fillStyle = T.dark ? '#1C1E24' : '#1E242D';
    c.fill();
    c.restore();
    // Outer metallic rim
    c.save();
    c.beginPath();
    c.roundRect(px, py, phoneW, phoneH, 42);
    c.strokeStyle = T.gold;
    c.globalAlpha = 0.65;
    c.lineWidth = 2.6;
    c.stroke();
    c.restore();
    const bezel = 14;
    const rect = drawImageFitBox(c, image, px + bezel, py + bezel, phoneW - bezel * 2, phoneH - bezel * 2, { cover: false, radius: 30 });
    // Dynamic island pill
    const pillW = Math.min(96, Math.round(phoneW * 0.28)), pillH = 18;
    c.save();
    c.beginPath();
    c.roundRect(px + (phoneW - pillW) / 2, py + bezel + 10, pillW, pillH, 9);
    c.fillStyle = '#090A0D';
    c.fill();
    c.restore();
    return rect;
  }
  // macOS Desktop / App Window Frame
  const topBarH = 44;
  c.save();
  c.shadowColor = T.dark ? 'rgba(0,0,0,0.58)' : 'rgba(15,23,42,0.18)';
  c.shadowBlur = 38;
  c.shadowOffsetY = 16;
  c.beginPath();
  c.roundRect(x, y, w, h, 22);
  c.fillStyle = T.dark ? '#181A20' : '#FFFFFF';
  c.fill();
  c.restore();
  // Window top chrome bar
  c.save();
  c.beginPath();
  c.roundRect(x, y, w, topBarH + 14, 22);
  c.fillStyle = T.dark ? '#23262E' : '#F1F3F6';
  c.fill();
  c.fillRect(x, y + topBarH - 12, w, 12);
  const dotColors = ['#FF5F56', '#FFBD2E', '#27C93F'];
  dotColors.forEach((col, i) => {
    c.beginPath();
    c.arc(x + 26 + i * 22, y + topBarH / 2, 6.2, 0, Math.PI * 2);
    c.fillStyle = col;
    c.fill();
  });
  if (caption) {
    c.font = font(fonts.song, 19, 500, false);
    c.fillStyle = T.dark ? '#A0A7B4' : '#64748B';
    c.textBaseline = 'middle';
    const label = String(caption).slice(0, 34);
    const lw = c.measureText(label).width;
    c.fillText(label, x + Math.max(106, (w - lw) / 2), y + topBarH / 2, w - 140);
  }
  c.restore();
  const rect = drawImageFitBox(c, image, x + 8, y + topBarH, w - 16, h - topBarH - 8, { cover: false, radius: 14 });
  c.save();
  c.beginPath();
  c.roundRect(x, y, w, h, 22);
  c.strokeStyle = T.divider;
  c.lineWidth = 1.8;
  c.stroke();
  c.restore();
  return rect;
}

/** Real screenshot + glowing focus callout box, corner reticles, dim mask outside focus & badge label. */
function drawAnnotatedMedia(c, fonts, image, x, y, w, h, callout) {
  const rect = drawFramedMedia(c, image, x, y, w, h, { pad: 14, cover: false });
  const box = callout && typeof callout === 'object'
    ? { x: Math.max(0, Math.min(0.92, Number(callout.x) || 0.14)), y: Math.max(0, Math.min(0.92, Number(callout.y) || 0.2)), w: Math.max(0.08, Math.min(1, Number(callout.w) || 0.56)), h: Math.max(0.08, Math.min(1, Number(callout.h) || 0.34)), label: String(callout.label || '').trim() }
    : { x: 0.12, y: 0.18, w: 0.62, h: 0.36, label: '核心重点' };
  const bx = Math.round(rect.ix + rect.iw * box.x);
  const by = Math.round(rect.iy + rect.ih * box.y);
  const bw = Math.round(Math.min(rect.ix + rect.iw - bx - 4, rect.iw * box.w));
  const bh = Math.round(Math.min(rect.iy + rect.ih - by - 4, rect.ih * box.h));
  const hiColor = T.dark ? T.gold : '#DC2626';

  // Soft outer dimming mask leaving the focus box crystal clear
  c.save();
  c.beginPath();
  c.roundRect(rect.ix, rect.iy, rect.iw, rect.ih, 18);
  c.clip();
  c.fillStyle = 'rgba(10, 12, 16, 0.36)';
  c.beginPath();
  c.rect(rect.ix, rect.iy, rect.iw, rect.ih);
  c.roundRect(bx, by, bw, bh, 12);
  c.fill('evenodd');

  // Glowing highlight rectangle
  c.shadowColor = hiColor;
  c.shadowBlur = 18;
  c.strokeStyle = hiColor;
  c.lineWidth = 4.5;
  c.beginPath();
  c.roundRect(bx, by, bw, bh, 12);
  c.stroke();
  c.shadowBlur = 0;

  // Crisp corner reticles
  const arm = Math.min(24, Math.round(Math.min(bw, bh) * 0.28));
  c.strokeStyle = '#FFFFFF';
  c.lineWidth = 2.4;
  [[bx, by, 1, 1], [bx + bw, by, -1, 1], [bx, by + bh, 1, -1], [bx + bw, by + bh, -1, -1]].forEach(([cx, cy, sx, sy]) => {
    c.beginPath();
    c.moveTo(cx + sx * 4, cy + sy * (4 + arm));
    c.lineTo(cx + sx * 4, cy + sy * 4);
    c.lineTo(cx + sx * (4 + arm), cy + sy * 4);
    c.stroke();
  });

  // Floating callout badge anchored cleanly above or below focus box
  const badgeText = box.label || '重点标注';
  c.font = font(fonts.song, 24, 700, false);
  const tw = Math.min(rect.iw - 48, c.measureText(badgeText).width + 36);
  const th = 42;
  const tagX = Math.max(rect.ix + 12, Math.min(rect.ix + rect.iw - tw - 12, bx));
  const tagY = by - th - 12 >= rect.iy + 8 ? by - th - 12 : Math.min(rect.iy + rect.ih - th - 10, by + bh + 12);
  c.fillStyle = hiColor;
  c.beginPath();
  c.roundRect(tagX, tagY, tw, th, 10);
  c.fill();
  c.fillStyle = '#FFFFFF';
  c.textBaseline = 'middle';
  c.fillText(badgeText, tagX + 18, tagY + th / 2, tw - 36);
  c.restore();
  return rect;
}

function drawBadgePill(c, fonts, text, x, y, bg, fg = '#FFFFFF') {
  c.save();
  c.font = font(fonts.song, 22, 700, false);
  const w = Math.min(280, Math.round(c.measureText(text).width + 32));
  const h = 38;
  c.fillStyle = bg;
  c.beginPath();
  c.roundRect(x, y, w, h, 10);
  c.fill();
  c.fillStyle = fg;
  c.textBaseline = 'middle';
  c.fillText(text, x + 16, y + h / 2, w - 32);
  c.restore();
  return { w, h };
}

function photoShowcaseLayout(c, type, fonts, image, groups, y, bottom, opts = {}) {
  const style = opts.photoStyle || 'showcase';
  const imageB = opts.mediaImageB || null;
  const avail = bottom - y;
  const hasCopy = groups.length > 0;

  // 1. Dual-photo BEFORE / AFTER or A / B comparison
  if (style === 'compare' && imageB) {
    const labels = Array.isArray(opts.photoLabels) && opts.photoLabels.length >= 2
      ? opts.photoLabels
      : ['优化前 · BEFORE', '优化后 · AFTER'];
    const compH = hasCopy ? Math.max(460, Math.min(680, Math.round(avail * 0.62))) : Math.max(540, avail - 40);
    const gap = 24;
    const colW = Math.floor((WIDTH - gap) / 2);
    drawFramedMedia(c, image, L, y, colW, compH, { pad: 14 });
    drawBadgePill(c, fonts, labels[0] || 'BEFORE', L + 26, y + 26, 'rgba(15,23,42,0.82)', '#F8FAFC');
    drawFramedMedia(c, imageB, L + colW + gap, y, colW, compH, { pad: 14 });
    drawBadgePill(c, fonts, labels[1] || 'AFTER', L + colW + gap + 26, y + 26, T.gold, T.dark ? '#111214' : '#FFFFFF');
    // Center VS / Arrow Medallion
    const mx = L + colW + gap / 2, my = y + compH / 2;
    c.save();
    c.beginPath();
    c.arc(mx, my, 30, 0, Math.PI * 2);
    c.fillStyle = T.gold;
    c.fill();
    c.strokeStyle = T.dark ? '#111214' : '#FFFFFF';
    c.lineWidth = 4;
    c.stroke();
    c.font = font(fonts.number, 24, 700, false);
    c.fillStyle = T.dark ? '#111214' : '#FFFFFF';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('→', mx, my);
    c.restore();
    if (!hasCopy) return true;
    const copyTop = y + compH + 26;
    const copyH = bottom - copyTop;
    if (copyH >= 130) {
      const plan = type.fit(groups.slice(0, 3).join('\n'), { width: WIDTH - 84, max: 34, min: 22, maxHeight: copyH - 56, style: 'body', gap: 1.48 });
      if (plan) {
        const boxH = Math.min(copyH, Math.max(136, plan.height + 60));
        glass(c, L, copyTop, WIDTH, boxH, false);
        line(c, L + 28, copyTop + 30, L + 28, copyTop + boxH - 30, T.gold, 4);
        type.paint(plan, L + 52, copyTop + (boxH - plan.height) / 2, T.ivory);
      }
    }
    return true;
  }

  // 2. Editorial Split (left crisp photo + right structured takeaway cards)
  if (style === 'split' && hasCopy) {
    const splitH = Math.min(avail - 24, 820);
    const leftW = Math.round(WIDTH * 0.50);
    const rightX = L + leftW + 28;
    const rightW = WIDTH - leftW - 28;
    drawFramedMedia(c, image, L, y, leftW, splitH, { pad: 14 });
    const rows = groups.slice(0, 4);
    const cardGap = 18;
    const cardH = Math.floor((splitH - cardGap * Math.max(0, rows.length - 1)) / Math.max(1, rows.length));
    rows.forEach((txt, idx) => {
      const cy = y + idx * (cardH + cardGap);
      glass(c, rightX, cy, rightW, cardH, idx === 0);
      c.font = font(fonts.number, 24, 700, true);
      c.fillStyle = T.gold;
      c.textBaseline = 'top';
      c.fillText(String(idx + 1).padStart(2, '0'), rightX + 24, cy + 20);
      const p = type.fit(txt, { width: rightW - 52, max: 30, min: 20, maxHeight: cardH - 64, style: 'body', gap: 1.44 });
      if (p) type.paint(p, rightX + 24, cy + 54, T.ivory);
    });
    return true;
  }

  // 3. Device Frame / Annotated Focus / Showcase (top photo stage + bottom glass takeaway card)
  const frameH = hasCopy
    ? Math.max(460, Math.min(style === 'annotate' ? 740 : 690, Math.round(avail * (style === 'annotate' ? 0.64 : 0.58))))
    : Math.max(540, avail - 40);

  if (style === 'device-frame') {
    drawDeviceFramedMedia(c, fonts, image, L, y, WIDTH, frameH, opts.brandMark || opts.heading || '');
  } else if (style === 'annotate') {
    drawAnnotatedMedia(c, fonts, image, L, y, WIDTH, frameH, opts.photoCallout);
  } else {
    drawFramedMedia(c, image, L, y, WIDTH, frameH);
  }

  if (!hasCopy) return true;
  const copyTop = y + frameH + 26;
  const copyH = bottom - copyTop;
  if (copyH < 130) return true;
  const combined = groups.slice(0, 4).join('\n');
  const plan = type.fit(combined, { width: WIDTH - 84, max: 35, min: 21, maxHeight: copyH - 58, style: 'body', gap: 1.48 });
  if (plan) {
    const boxH = Math.min(copyH, Math.max(142, plan.height + 64));
    glass(c, L, copyTop, WIDTH, boxH, false);
    line(c, L + 28, copyTop + 32, L + 28, copyTop + boxH - 32, T.gold, 4);
    type.paint(plan, L + 52, copyTop + (boxH - plan.height) / 2, T.ivory);
    return true;
  }
  const fallback = planText(type, groups[0].slice(0, 80), WIDTH - 84, 24, 'body', 1.45);
  if (fallback) {
    glass(c, L, copyTop, WIDTH, Math.min(copyH, fallback.height + 56), false);
    type.paint(fallback, L + 44, copyTop + 28, T.ivory);
  }
  return true;
}

function drawFooterBar(c, fonts, pageIndex, totalPages, brandMark, canvasW = W, footerY = 1560, showDecor = true) {
  const leftX = L, rightX = canvasW - L;
  const safeBrand = String(brandMark || '').trim().slice(0, 40);
  if (safeBrand) {
    dot(c, leftX + 6, footerY, 5, T.gold);
    c.font = font(fonts.song, 23, 600, false);
    c.fillStyle = T.mutedMark;
    c.textBaseline = 'middle';
    c.fillText(safeBrand, leftX + 22, footerY);
  }
  if (!showDecor) return;
  const currentIdx = Math.max(0, Math.min(totalPages - 1, pageIndex));
  if (totalPages > 1) {
    const step = 28;
    const activeW = 36;
    const totalW = (totalPages - 1) * step + activeW;
    let dx = safeBrand ? Math.max((canvasW - totalW) / 2, leftX + 360) : (canvasW - totalW) / 2;
    if (!safeBrand) line(c, leftX, footerY, dx - 30, footerY, T.divider, 1);
    const rightLimit = T.ornament === 'seal' ? rightX - 64 : rightX;
    if (dx + totalW + 30 < rightLimit) line(c, dx + totalW + 30, footerY, rightLimit, footerY, T.divider, 1);
    for (let i = 0; i < totalPages; i++) {
      if (i === currentIdx) {
        c.fillStyle = T.gold;
        c.beginPath();
        c.roundRect(dx, footerY - 4.5, activeW, 9, 4.5);
        c.fill();
        dx += activeW + 16;
      } else {
        dot(c, dx + 5, footerY, 4.5, T.divider);
        dx += step;
      }
    }
  } else if (safeBrand) {
    const brandW = c.measureText(safeBrand).width;
    const rightLimit = T.ornament === 'seal' ? rightX - 64 : rightX;
    if (leftX + 46 + brandW < rightLimit) line(c, leftX + 46 + brandW, footerY, rightLimit, footerY, T.divider, 1);
  }
  if (T.ornament === 'seal') {
    c.font = font(fonts.song, 24, 700, false);
    c.fillStyle = T.gold;
    c.textBaseline = 'middle';
    const glyphW = c.measureText('印').width;
    c.fillText('印', rightX - 24 - glyphW / 2, footerY);
  }
}

function drawPanoramicBg(c, outW, outH, showDecor) {
  c.fillStyle = linear(c, 0, 0, outW, outH, T.bgStops);
  c.fillRect(0, 0, outW, outH);
  if (!showDecor) return;
  if (T.ornament === 'apple') {
    c.fillStyle = T.dark
      ? radial(c, outW * 0.5, outH * 0.25, outW * 0.5, outH * 0.35, outW * 0.55, [[0, '#2997FF1C'], [.5, '#0071E308'], [1, '#00000000']])
      : radial(c, outW * 0.5, outH * 0.2, outW * 0.5, outH * 0.3, outW * 0.6, [[0, '#FFFFFFEE'], [.55, '#FFFFFF44'], [1, '#F5F5F700']]);
    c.fillRect(0, 0, outW, outH);
    return;
  }
  if (T.dark) {
    c.fillStyle = radial(c, outW * 0.5, outH * 0.48, outW * 0.5, outH * 0.5, outW * 0.58, [[0, T.gold + '1F'], [.45, T.gold + '0A'], [1, '#00000000']]);
    c.fillRect(0, 0, outW, outH);
    c.save();
    c.strokeStyle = T.divider;
    c.lineWidth = 1.6;
    c.beginPath();
    c.ellipse(outW * 0.12, outH * 0.52, outH * 0.52, outH * 0.36, -0.32, 0, Math.PI * 2);
    c.stroke();
    c.beginPath();
    c.ellipse(outW * 0.88, outH * 0.48, outH * 0.52, outH * 0.36, 0.32, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = linear(c, 0, outH * 0.86, outW, outH * 0.72, T.ruleStops);
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(0, outH * 0.88);
    c.bezierCurveTo(outW * 0.32, outH * 0.76, outW * 0.68, outH * 0.92, outW, outH * 0.78);
    c.stroke();
    c.restore();
  } else if (T.ornament === 'swiss' || T.ornament === 'klein') {
    if (T.ornament === 'klein') {
      c.fillStyle = T.gold;
      c.fillRect(0, 0, outW, 10);
    }
    for (let gx = 92; gx < outW; gx += 184) line(c, gx, 0, gx, outH, T.divider, 0.7);
    for (let gy = 92; gy < outH; gy += 184) line(c, 0, gy, outW, gy, T.divider, 0.7);
    c.fillStyle = T.gold;
    c.fillRect(58, 42, 92, 8);
  } else {
    c.strokeStyle = T.divider;
    c.lineWidth = 1.5;
    c.strokeRect(32, 32, outW - 64, outH - 64);
    c.strokeStyle = T.gold + '44';
    c.lineWidth = 1;
    c.strokeRect(42, 42, outW - 84, outH - 84);
  }
}

async function renderWeChatCoverEditorial(note, page, { aiArtImage, mediaImage, brandMark, fonts, scaleFactor = 1, showDecor = true }) {
  const outW = 1800, outH = 766;
  const canvas = createCanvas(outW, outH);
  const c = canvas.getContext('2d');
  const type = typeEngine(c, fonts, { scaleFactor });

  if (aiArtImage && !mediaImage) {
    drawPanoramicBg(c, outW, outH, showDecor);
    const padX = 88;
    const artW = 636, artH = outH - 144;
    const artX = outW - padX - artW, artY = 72;
    drawSquircleArtTile(c, aiArtImage, artX, artY, artW, artH, 28);

    const textW = artX - padX - 64;
    const kicker = String(brandMark || note.author || 'APPLE STUDIO · 深度专栏').trim().slice(0, 28);
    const heading = String(page.heading || note.title || '公众号深度专题').replace(/\r\n?/g, '\n');
    const copyRaw = String(page.copy || note.digest || note.idea || '').replace(/\r\n?/g, '\n').trim();
    const subText = copyRaw.split('\n').filter(Boolean).slice(0, 2).join(' · ').slice(0, 72);
    const headPlan = type.fit(heading, { width: textW, max: 74, min: 40, maxHeight: 300, maxLines: 3, style: 'title', gap: 1.22, accent: accentsFor(heading) })
      || planText(type, heading.slice(0, 32), textW, 42, 'title', 1.22);
    const subPlan = subText
      ? type.fit(subText, { width: textW, max: 28, min: 20, maxHeight: 112, maxLines: 2, style: 'body', gap: 1.46 })
      : null;
    const totalH = (showDecor && kicker ? 48 : 0) + (headPlan ? headPlan.height : 110) + 34 + (subPlan ? subPlan.height : 0);
    let cy = Math.round((outH - totalH) / 2);
    if (showDecor && kicker) {
      drawKickerPill(c, fonts, kicker, padX, cy);
      cy += 52;
    }
    if (headPlan) {
      type.paint(headPlan, padX, cy, T.ivory);
      cy += headPlan.height + 16;
    }
    flourish(c, padX, cy, 140);
    cy += 28;
    if (subPlan) {
      type.paint(subPlan, padX, cy, T.paper);
    }
    return canvas.encode('png');
  }

  if (mediaImage) {
    // Cinematic panoramic photo fill + rich readability scrim
    const imgRatio = mediaImage.width / Math.max(1, mediaImage.height);
    const boxRatio = outW / outH;
    let dw, dh, dx, dy;
    if (imgRatio > boxRatio) { dh = outH; dw = outH * imgRatio; dx = (outW - dw) / 2; dy = 0; }
    else { dw = outW; dh = outW / imgRatio; dx = 0; dy = (outH - dh) / 2; }
    c.drawImage(mediaImage, dx, dy, dw, dh);
    const scrim = c.createRadialGradient(outW / 2, outH / 2, 120, outW / 2, outH / 2, outW * 0.56);
    scrim.addColorStop(0, T.dark ? '#0B0C0FD6' : '#0B0C0FC8');
    scrim.addColorStop(0.65, '#0B0C0FA8');
    scrim.addColorStop(1, '#0B0C0F85');
    c.fillStyle = scrim;
    c.fillRect(0, 0, outW, outH);
  } else {
    drawPanoramicBg(c, outW, outH, showDecor);
  }

  // Central 1:1 Share Safe Zone (766x766 centered at x=517..1283): keep ALL key text safely inside 688px width!
  const cx = outW / 2;
  const plinthW = 860, plinthH = 606;
  const plinthX = Math.round(cx - plinthW / 2), plinthY = Math.round((outH - plinthH) / 2);
  if (!mediaImage) {
    glass(c, plinthX, plinthY, plinthW, plinthH, true);
    if (showDecor && T.ornament !== 'apple') {
      const tick = 22;
      line(c, plinthX + 26, plinthY + 26, plinthX + 26 + tick, plinthY + 26, T.gold + '99', 2);
      line(c, plinthX + 26, plinthY + 26, plinthX + 26, plinthY + 26 + tick, T.gold + '99', 2);
      line(c, plinthX + plinthW - 26, plinthY + plinthH - 26, plinthX + plinthW - 26 - tick, plinthY + plinthH - 26, T.gold + '99', 2);
      line(c, plinthX + plinthW - 26, plinthY + plinthH - 26, plinthX + plinthW - 26, plinthY + plinthH - 26 - tick, T.gold + '99', 2);
    }
  }

  const inkTitle = mediaImage ? '#F8F4EC' : T.ivory;
  const inkSub = mediaImage ? '#E5DDD0' : T.paper;
  const safeTextW = 688;
  const safeTextX = Math.round(cx - safeTextW / 2);

  const kicker = String(brandMark || note.author || '深度图文 · 公众号').trim().slice(0, 28);
  const heading = String(page.heading || note.title || '公众号深度专题').replace(/\r\n?/g, '\n');
  const copyRaw = String(page.copy || note.digest || note.idea || '').replace(/\r\n?/g, '\n').trim();
  const subText = copyRaw.split('\n').filter(Boolean).slice(0, 2).join(' · ').slice(0, 68);

  const headPlan = type.fit(heading, { width: safeTextW, max: 82, min: 42, maxHeight: 320, maxLines: 3, style: 'title', gap: 1.24, accent: accentsFor(heading) })
    || planText(type, heading.slice(0, 32), safeTextW, 44, 'title', 1.24);
  const subPlan = subText
    ? type.fit(subText, { width: safeTextW - 36, max: 28, min: 20, maxHeight: 112, maxLines: 2, style: 'body', gap: 1.48 })
    : null;

  const kickerH = showDecor ? 46 : 0;
  const ruleGap = 36;
  const totalContentH = kickerH + (headPlan ? headPlan.height : 120) + ruleGap + (subPlan ? subPlan.height + 16 : 0);
  let cursorY = Math.round((outH - totalContentH) / 2);

  if (showDecor && kicker) {
    c.font = font(fonts.song, 23, 600, false);
    c.textBaseline = 'alphabetic';
    const kw = c.measureText(kicker).width;
    const pillW = Math.min(safeTextW, kw + 48);
    const pillX = cx - pillW / 2;
    c.save();
    c.beginPath();
    c.roundRect(pillX, cursorY - 2, pillW, 38, 19);
    c.fillStyle = T.gold + (T.dark || mediaImage ? '2E' : '1C');
    c.fill();
    c.strokeStyle = T.gold + '80';
    c.lineWidth = 1.2;
    c.stroke();
    c.restore();
    c.fillStyle = mediaImage ? '#FFD194' : T.gold;
    c.fillText(kicker, cx - kw / 2, cursorY + 25);
    cursorY += kickerH + 8;
  }

  if (headPlan) {
    type.paint(headPlan, safeTextX, cursorY, inkTitle, safeTextW);
    cursorY += headPlan.height + 16;
  }

  const ruleW = 190;
  if (showDecor) flourish(c, cx - ruleW / 2, cursorY + 4, ruleW);
  else line(c, cx - ruleW / 2, cursorY + 8, cx + ruleW / 2, cursorY + 8, T.gold, 2.4);
  cursorY += ruleGap;

  if (subPlan) {
    type.paint(subPlan, safeTextX + 18, cursorY, inkSub, safeTextW - 36);
  }

  // Subtle wing colophon on panoramic edges (gracefully cropped out in 1:1 share thumbnail!)
  if (showDecor && !mediaImage) {
    const labelL = 'WECHAT EDITORIAL';
    c.font = font(fonts.number, 20, 400, true);
    c.fillStyle = T.mutedMark;
    c.textBaseline = 'middle';
    c.fillText(labelL, 64, outH - 54);
    const ratioTag = '2.35 : 1';
    const rw = c.measureText(ratioTag).width;
    c.fillText(ratioTag, outW - 64 - rw, outH - 54);
  }

  return canvas.encode('png');
}

function drawKickerPill(c, fonts, text, x, y) {
  c.font = font(fonts.song, 20, 700, false);
  c.textBaseline = 'alphabetic';
  const tw = c.measureText(text).width;
  const pw = tw + 34, ph = 34;
  c.save();
  c.beginPath();
  c.roundRect(x, y, pw, ph, 17);
  if (T.ornament === 'apple') {
    c.fillStyle = T.gold + (T.dark ? '24' : '16');
    c.fill();
  } else {
    c.fillStyle = T.gold + (T.dark ? '2A' : '18');
    c.fill();
    c.strokeStyle = T.gold + '78';
    c.lineWidth = 1.2;
    c.stroke();
  }
  c.restore();
  c.fillStyle = T.gold;
  c.fillText(text, x + 17, y + 24);
  return pw;
}

function drawBarChartBox(c, type, fonts, series, x, y, w, h) {
  glass(c, x, y, w, h, true);
  const items = (series?.items || []).slice(0, 6);
  if (!items.length) return;
  const padL = 34, padR = 36, padT = 34, padB = 54;
  const labelW = Math.min(340, Math.round(w * 0.24));
  const negValRoom = series.hasNegative ? 116 : 0;
  const valRoom = 156;
  const plotX = x + padL + labelW + 24 + negValRoom;
  const plotW = Math.max(220, w - padL - labelW - 24 - negValRoom - valRoom - padR);
  const plotY = y + padT;
  const plotH = Math.max(160, h - padT - padB);

  const minV = series.hasNegative ? Math.min(0, series.minVal) : 0;
  const maxV = Math.max(0, series.maxVal);
  const range = Math.max(1e-6, maxV - minV);
  const zeroRatio = (0 - minV) / range;
  const zeroX = plotX + Math.round(plotW * zeroRatio);

  // Subtle vertical gridlines & bottom numeric axis ticks
  const ticks = series.hasNegative ? [minV, 0, maxV] : [0, maxV * 0.25, maxV * 0.5, maxV * 0.75, maxV];
  const sampleUnit = items.find(i => i.unit)?.unit || '';
  c.save();
  for (const tv of ticks) {
    const tx = plotX + Math.round(((tv - minV) / range) * plotW);
    const isZero = Math.abs(tv) < 1e-6;
    c.beginPath();
    c.setLineDash(isZero ? [] : [5, 6]);
    c.moveTo(tx, plotY);
    c.lineTo(tx, plotY + plotH);
    c.strokeStyle = isZero ? T.gold + '99' : T.divider;
    c.lineWidth = isZero ? 1.8 : 1;
    c.stroke();
    c.setLineDash([]);
    const tickLabel = Number.isInteger(tv) ? `${tv}${sampleUnit}` : `${Number(tv.toFixed(1))}${sampleUnit}`;
    c.font = font(fonts.number, 20, 400, false);
    c.fillStyle = T.mutedMark;
    c.textBaseline = 'top';
    const tw = c.measureText(tickLabel).width;
    c.fillText(tickLabel, Math.max(plotX, Math.min(plotX + plotW - tw, tx - tw / 2)), plotY + plotH + 14);
  }
  c.restore();

  const peakAbs = Math.max(...items.map(it => Math.abs(it.value)), 1e-6);
  const rowH = plotH / items.length;
  const barH = Math.max(26, Math.min(50, Math.round(rowH * 0.52)));

  items.forEach((it, idx) => {
    const cy = plotY + idx * rowH + rowH / 2;
    const isPeak = Math.abs(it.value) >= peakAbs * 0.999;
    const isNeg = it.value < 0;

    // Left category label (+ optional short note)
    const lblPlan = type.fit(it.label, { width: labelW - 8, max: items.length <= 4 ? 27 : 23, min: 18, maxLines: 2, style: 'label', gap: 1.28 });
    if (lblPlan) {
      const ly = cy - lblPlan.height / 2 - (it.note && rowH >= 84 ? 10 : 0);
      // Right-align inside label column
      c.save();
      type.paint(lblPlan, x + padL + labelW - Math.max(...lblPlan.rows.map(r => r.width)), ly, isPeak ? T.ivory : T.paper);
      c.restore();
      if (it.note && rowH >= 84) {
        c.font = font(fonts.song, 17, 400, false);
        c.fillStyle = T.mutedMark;
        c.textBaseline = 'top';
        const nw = Math.min(labelW - 8, c.measureText(it.note).width);
        c.fillText(it.note, x + padL + labelW - nw, ly + lblPlan.height + 2, labelW - 8);
      }
    }

    // Track backdrop for all-positive bars
    if (!series.hasNegative) {
      c.save();
      c.beginPath();
      c.roundRect(plotX, cy - barH / 2, plotW, barH, Math.min(12, barH / 2));
      c.fillStyle = T.dark ? '#FFFFFF0A' : '#00000008';
      c.fill();
      c.restore();
    }

    // Proportional bar
    const rawEnd = plotX + ((it.value - minV) / range) * plotW;
    const bx = isNeg ? Math.min(rawEnd, zeroX - 8) : zeroX;
    const bw = Math.max(10, Math.abs(rawEnd - zeroX));
    const barRadius = T.ornament === 'apple' ? Math.round(barH / 2) : Math.min(12, barH / 2);
    c.save();
    c.beginPath();
    c.roundRect(bx, cy - barH / 2, bw, barH, barRadius);
    if (T.ornament === 'apple') {
      c.fillStyle = isNeg ? '#8E8E93' : isPeak ? APPLE_CHART_PALETTE[0] : APPLE_CHART_PALETTE[idx % APPLE_CHART_PALETTE.length] + (T.dark ? 'C8' : 'D8');
    } else if (isPeak && !isNeg) {
      c.fillStyle = linear(c, bx, cy, bx + bw, cy, T.accentStops);
      if (T.dark) { c.shadowColor = T.shadowHot; c.shadowBlur = 18; }
    } else if (isNeg) {
      c.fillStyle = T.dark ? '#64748BCC' : '#64748B99';
    } else {
      c.fillStyle = T.gold + (T.dark ? '6E' : '58');
    }
    c.fill();
    c.shadowBlur = 0;
    if (T.ornament !== 'apple') {
      c.strokeStyle = isPeak ? T.gold : (isNeg ? T.divider : T.gold + '99');
      c.lineWidth = isPeak ? 1.6 : 1;
      c.stroke();
    }
    c.restore();

    // Exact numeric value label right outside bar tip
    c.font = font(fonts.number, isPeak ? 30 : 26, 700, T.ornament !== 'apple');
    c.fillStyle = isPeak ? T.gold : T.ivory;
    c.textBaseline = 'middle';
    const vw = c.measureText(it.rawValue).width;
    const vx = isNeg ? Math.max(x + padL + labelW + 18, bx - vw - 16) : Math.min(x + w - padR - vw, bx + bw + 16);
    c.fillText(it.rawValue, vx, cy + 1);
  });
}

function drawTrendChartBox(c, type, fonts, series, x, y, w, h) {
  glass(c, x, y, w, h, true);
  const items = (series?.items || []).slice(0, 7);
  if (!items.length) return;
  const padL = 128, padR = 64, padT = 76, padB = 82;
  const px = x + padL, py = y + padT;
  const pw = Math.max(240, w - padL - padR);
  const ph = Math.max(160, h - padT - padB);

  const rawMin = series.minVal;
  const rawMax = series.maxVal;
  const span = Math.max(1e-6, rawMax - rawMin);
  const yMin = series.hasNegative ? rawMin - span * 0.18 : Math.max(0, rawMin - span * 0.22);
  const yMax = rawMax + span * 0.22;
  const ySpan = Math.max(1e-6, yMax - yMin);
  const sampleUnit = items.find(i => i.unit)?.unit || '';

  // 4 horizontal gridlines & Y-axis labels
  c.save();
  for (let g = 0; g <= 3; g++) {
    const frac = g / 3;
    const gy = py + ph - frac * ph;
    const val = yMin + frac * ySpan;
    c.beginPath();
    c.setLineDash(g === 0 ? [] : [5, 6]);
    c.moveTo(px, gy);
    c.lineTo(px + pw, gy);
    c.strokeStyle = g === 0 ? T.gold + '88' : T.divider;
    c.lineWidth = g === 0 ? 1.5 : 1;
    c.stroke();
    c.setLineDash([]);
    const tickTxt = `${Math.abs(val) >= 100 ? Math.round(val) : Number(val.toFixed(1))}${sampleUnit}`;
    c.font = font(fonts.number, 20, 400, false);
    c.fillStyle = T.mutedMark;
    c.textBaseline = 'middle';
    const tw = c.measureText(tickTxt).width;
    c.fillText(tickTxt, px - tw - 16, gy);
  }
  c.restore();

  const pts = items.map((it, idx) => {
    const fx = items.length === 1 ? 0.5 : idx / (items.length - 1);
    const fy = (it.value - yMin) / ySpan;
    return {
      ...it,
      x: px + fx * pw,
      y: py + ph - fy * ph,
    };
  });

  // Soft translucent area gradient fill under curve
  c.save();
  c.beginPath();
  c.moveTo(pts[0].x, py + ph);
  for (const pt of pts) c.lineTo(pt.x, pt.y);
  c.lineTo(pts.at(-1).x, py + ph);
  c.closePath();
  c.fillStyle = linear(c, px, py, px, py + ph, [[0, T.gold + (T.dark ? '42' : '2E')], [0.7, T.gold + '12'], [1, T.gold + '00']]);
  c.fill();

  // Main polyline
  c.beginPath();
  pts.forEach((pt, idx) => { if (idx === 0) c.moveTo(pt.x, pt.y); else c.lineTo(pt.x, pt.y); });
  c.strokeStyle = linear(c, px, py, px + pw, py, T.accentStops);
  c.lineWidth = 4.6;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  if (T.dark) { c.shadowColor = T.shadowHot; c.shadowBlur = 16; }
  c.stroke();
  c.restore();

  const peakVal = Math.max(...pts.map(p => p.value));
  pts.forEach((pt, idx) => {
    const isPeak = pt.value >= peakVal - 1e-6;
    // Vertical subtle guide from node to x-axis
    line(c, pt.x, pt.y + 10, pt.x, py + ph, T.divider, 0.9);
    // Data node
    dot(c, pt.x, pt.y, isPeak ? 13 : 9, T.gold + '38');
    dot(c, pt.x, pt.y, isPeak ? 8 : 6, T.gold);
    dot(c, pt.x, pt.y, 3, T.ivory);

    // Numeric value above node
    c.font = font(fonts.number, isPeak ? 28 : 24, 700, true);
    c.fillStyle = isPeak ? T.gold : T.ivory;
    c.textBaseline = 'alphabetic';
    const vw = c.measureText(pt.rawValue).width;
    const vx = Math.max(x + 24, Math.min(x + w - 24 - vw, pt.x - vw / 2));
    c.fillText(pt.rawValue, vx, Math.max(y + 34, pt.y - 18));

    // X-axis time label
    c.font = font(fonts.song, 22, 600, false);
    c.fillStyle = isPeak ? T.ivory : T.paper;
    c.textBaseline = 'top';
    const lw = c.measureText(pt.label).width;
    const lx = Math.max(x + 20, Math.min(x + w - 20 - lw, pt.x - lw / 2));
    c.fillText(pt.label, lx, py + ph + 18);
    if (pt.note && items.length <= 5) {
      c.font = font(fonts.song, 16, 400, false);
      c.fillStyle = T.mutedMark;
      const nw = Math.min(180, c.measureText(pt.note).width);
      c.fillText(pt.note, Math.max(x + 20, Math.min(x + w - 20 - nw, pt.x - nw / 2)), py + ph + 46, 180);
    }
  });
}

function drawTimelineLandscape(c, type, fonts, nodes, x, y, w, h) {
  const list = nodes.slice(0, 5);
  const n = list.length;
  const gap = 22;
  const cardW = Math.floor((w - gap * (n - 1)) / n);
  const axisY = y + 92;
  const firstCx = x + cardW / 2;
  const lastCx = x + (n - 1) * (cardW + gap) + cardW / 2;

  // Main horizontal track rail
  line(c, firstCx, axisY, lastCx, axisY, linear(c, firstCx, axisY, lastCx, axisY, T.accentStops), 3.2);

  list.forEach((node, idx) => {
    const cx = x + idx * (cardW + gap);
    const midX = cx + cardW / 2;
    const isHighlight = idx === n - 1 || idx === 0;

    // Directional chevron midway to next node
    if (idx < n - 1) {
      const nextMid = x + (idx + 1) * (cardW + gap) + cardW / 2;
      const arrX = (midX + nextMid) / 2;
      c.save();
      c.strokeStyle = T.gold;
      c.lineWidth = 2.4;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(arrX - 6, axisY - 7);
      c.lineTo(arrX + 4, axisY);
      c.lineTo(arrX - 6, axisY + 7);
      c.stroke();
      c.restore();
    }

    // Marker date/stage pill above rail
    c.font = font(fonts.song, 23, 700, false);
    c.textBaseline = 'alphabetic';
    const mw = Math.min(cardW - 28, c.measureText(node.marker).width);
    const pillW = mw + 36;
    c.save();
    c.beginPath();
    c.roundRect(midX - pillW / 2, y + 14, pillW, 42, 21);
    c.fillStyle = isHighlight ? T.gold + (T.dark ? '38' : '24') : (T.dark ? '#FFFFFF12' : '#0000000A');
    c.fill();
    c.strokeStyle = isHighlight ? T.gold : T.divider;
    c.lineWidth = 1.5;
    c.stroke();
    c.restore();
    c.fillStyle = isHighlight ? T.gold : T.ivory;
    c.fillText(node.marker, midX - mw / 2, y + 43, cardW - 28);

    // Axis node & stem
    dot(c, midX, axisY, 15, T.gold + '30');
    dot(c, midX, axisY, 8.5, T.gold);
    dot(c, midX, axisY, 3.2, T.ivory);
    line(c, midX, axisY + 14, midX, axisY + 46, T.gold + '88', 1.8);

    // Aligned milestone card
    const cardY = axisY + 46;
    const cardH = Math.max(220, h - (cardY - y));
    glass(c, cx, cardY, cardW, cardH, isHighlight);
    const padX = 26;
    const innerW = cardW - padX * 2;
    const titlePlan = type.fit(node.title, { width: innerW, max: n <= 3 ? 34 : 28, min: 20, maxHeight: Math.round(cardH * 0.44), maxLines: 4, style: 'label', gap: 1.36, accent: accentsFor(node.title) });
    const detailPlan = node.detail ? type.fit(node.detail, { width: innerW, max: n <= 3 ? 26 : 23, min: 18, maxHeight: Math.round(cardH * 0.44), maxLines: 5, style: 'body', gap: 1.5 }) : null;
    const contentH = (titlePlan ? titlePlan.height : 0) + (detailPlan ? 36 + detailPlan.height : 0);
    let curY = cardY + Math.max(36, Math.round((cardH - contentH - 36) * 0.42));
    if (titlePlan) {
      type.paint(titlePlan, cx + padX, curY, T.ivory);
      curY += titlePlan.height + 16;
    }
    if (detailPlan) {
      line(c, cx + padX, curY, cx + padX + Math.min(84, innerW * 0.4), curY, T.gold + '88', 2.2);
      curY += 20;
      type.paint(detailPlan, cx + padX, curY, T.paper);
    }
    // Subtle editorial step numeral anchored cleanly in the lower-right corner
    c.font = font(fonts.number, 54, 700, true);
    c.fillStyle = T.gold + (T.dark ? '26' : '1F');
    c.textBaseline = 'alphabetic';
    const stepNum = String(idx + 1).padStart(2, '0');
    const snw = c.measureText(stepNum).width;
    c.fillText(stepNum, cx + cardW - padX - snw, cardY + cardH - 26);
  });
}

function drawComparisonLandscape(c, type, fonts, copy, groups, x, y, w, h, heading = '') {
  const lines = String(copy || '').replace(/\r\n?/g, '\n').split('\n').map(l => l.replace(/^[-*•\s]+/, '').trim()).filter(Boolean);
  const headVs = parseMarkedText(heading).plain.split(/\s*(?:vs\.?|VS\.?|对比)\s*/u).map(s => s.trim()).filter(Boolean);
  const leftHead = headVs.length >= 2 && headVs[0].length <= 16 ? headVs[0] : '视角 A · 对比项';
  const rightHead = headVs.length >= 2 && headVs[1].length <= 16 ? headVs[1] : '视角 B · 核心差异';
  const pairs = [];
  for (const raw of lines.slice(0, 6)) {
    const colon = raw.search(/[：:]/u);
    const hasDim = colon > 0 && colon <= 14;
    const dim = hasDim ? raw.slice(0, colon).trim() : '';
    const rest = hasDim ? raw.slice(colon + 1).trim() : raw;
    const vs = rest.split(/\s*(?:vs\.?|VS\.?|｜|\||对比|而非)\s*/u).map(s => s.trim()).filter(Boolean);
    if (vs.length >= 2) pairs.push({ dim, left: vs[0], right: vs.slice(1).join(' / ') });
  }
  if (pairs.length >= 2) {
    const colGap = 54;
    const colW = Math.floor((w - colGap) / 2);
    const leftX = x, rightX = x + colW + colGap;
    glass(c, leftX, y, colW, h, false);
    glass(c, rightX, y, colW, h, true);

    const midX = x + colW + colGap / 2;
    const midY = y + h / 2;
    dot(c, midX, midY, 32, T.dark ? '#1C1B1E' : '#FFFFFF');
    c.save();
    c.beginPath();
    c.arc(midX, midY, 32, 0, Math.PI * 2);
    c.strokeStyle = T.gold;
    c.lineWidth = 2.2;
    c.stroke();
    c.restore();
    c.font = font(fonts.number, 24, 700, T.ornament !== 'apple');
    c.fillStyle = T.gold;
    c.textBaseline = 'middle';
    const vsw = c.measureText('VS').width;
    c.fillText('VS', midX - vsw / 2, midY + 1);

    const headH = 56;
    c.font = font(fonts.song, 23, 700, false);
    c.textBaseline = 'middle';
    c.fillStyle = T.mutedMark;
    c.fillText(leftHead, leftX + 34, y + headH / 2 + 6);
    c.fillStyle = T.gold;
    c.fillText(rightHead, rightX + 34, y + headH / 2 + 6);
    line(c, leftX + 28, y + headH + 8, leftX + colW - 28, y + headH + 8, T.divider, 1.1);
    line(c, rightX + 28, y + headH + 8, rightX + colW - 28, y + headH + 8, T.gold + '88', 1.8);

    const availH = h - headH - 36;
    const rowH = availH / pairs.length;
    pairs.forEach((p, idx) => {
      const ry = y + headH + 20 + idx * rowH;
      if (idx > 0) {
        line(c, leftX + 28, ry, leftX + colW - 28, ry, T.divider, 0.9);
        line(c, rightX + 28, ry, rightX + colW - 28, ry, T.divider, 0.9);
      }
      const lText = p.dim ? `${p.dim}：${p.left}` : p.left;
      const rText = p.dim ? `${p.dim}：${p.right}` : p.right;
      const lp = type.fitSafe(lText, { width: colW - 68, max: 27, min: 15, maxHeight: Math.max(48, rowH - 18), style: 'body', gap: 1.4 });
      const rp = type.fitSafe(rText, { width: colW - 68, max: 27, min: 15, maxHeight: Math.max(48, rowH - 18), style: 'label', gap: 1.4 });
      if (lp) type.paint(lp, leftX + 34, ry + (rowH - lp.height) / 2, T.paper, null, { x: leftX + 16, y: ry + 4, w: colW - 32, h: Math.max(32, rowH - 8) });
      if (rp) type.paint(rp, rightX + 34, ry + (rowH - rp.height) / 2, T.ivory, null, { x: rightX + 16, y: ry + 4, w: colW - 32, h: Math.max(32, rowH - 8) });
    });
    return;
  }

  // Multi-Tier Bento Comparison (e.g., 2-4 tiers + optional bottom takeaway pill "配对：...")
  const tierItemsRaw = (lines.length >= 2 ? lines : groups).slice(0, 6);
  let footerNote = '';
  if (tierItemsRaw.length >= 3 && /^(?:配对|建议|结论|总结|推荐|提示|口诀|适用)[：:]/u.test(tierItemsRaw.at(-1))) {
    footerNote = tierItemsRaw.pop();
  }
  const tiers = tierItemsRaw.slice(0, 4);
  if (tiers.length >= 2) {
    const footH = footerNote ? 64 : 0;
    const footGap = footerNote ? 18 : 0;
    const gridH = h - footH - footGap;
    const colGap = 24;
    const n = tiers.length;
    const colW = Math.floor((w - colGap * (n - 1)) / n);
    tiers.forEach((rawTier, idx) => {
      const cx = x + idx * (colW + colGap);
      const isPeak = idx === n - 1;
      glass(c, cx, y, colW, gridH, isPeak);
      const padX = n >= 4 ? 22 : 28;
      const innerW = colW - padX * 2;
      const [rawLabel, rawBody] = groupLabel(rawTier, false);
      const cleanLabel = rawLabel ? rawLabel.replace(/[：:]$/u, '').trim() : `方案 ${String(idx + 1).padStart(2, '0')}`;
      const bodyText = (rawBody || rawTier).trim();
      const numMatch = bodyText.match(/([+-]?\d+(?:\.\d+)?\s*(?:%|％|倍|[xX]))/u);
      const heroStat = numMatch ? numMatch[1].replace(/\s+/g, '') : '';

      // Top clean Apple pill badge (+ SF-Symbol icon badge on Apple styles)
      const pillAvailW = Math.max(76, innerW - (T.ornament === 'apple' ? 46 : 0));
      let tagFontSize = 21;
      c.font = font(fonts.number, tagFontSize, 700, false);
      if (c.measureText(cleanLabel).width + 34 > pillAvailW) {
        tagFontSize = 17;
        c.font = font(fonts.number, tagFontSize, 700, false);
      }
      const tagW = Math.min(pillAvailW, Math.max(76, c.measureText(cleanLabel).width + 34));
      c.save();
      c.beginPath();
      c.roundRect(cx + padX, y + 26, tagW, 34, 17);
      c.fillStyle = isPeak ? T.gold : (T.dark ? 'rgba(255,255,255,0.10)' : '#EAEAEF');
      c.fill();
      c.restore();
      c.fillStyle = isPeak ? '#FFFFFF' : T.ivory;
      c.textBaseline = 'middle';
      c.fillText(cleanLabel, cx + padX + 17, y + 43, Math.max(40, tagW - 34));
      if (T.ornament === 'apple') {
        drawAppleIconBadge(c, `${cleanLabel} ${bodyText}`, cx + colW - padX - 36, y + 25, 36, isPeak);
      }

      // Stepped Horizontal Intensity Meter (visual progression across columns)
      const segY = y + 76;
      const segGap = 7;
      const segW = Math.floor((innerW - segGap * (n - 1)) / n);
      for (let s = 0; s < n; s++) {
        c.save();
        c.beginPath();
        c.roundRect(cx + padX + s * (segW + segGap), segY, segW, 6, 3);
        c.fillStyle = s <= idx ? (isPeak ? T.gold : T.gold + 'B8') : (T.dark ? 'rgba(255,255,255,0.10)' : '#E5E5EA');
        c.fill();
        c.restore();
      }

      const statReserve = heroStat ? 102 : 0;
      const bodyTopY = y + 100;
      const bodyMaxH = Math.max(72, gridH - (bodyTopY - y) - statReserve - 20);
      const bp = type.fitSafe(bodyText, { width: innerW, max: n <= 3 ? 28 : 23, min: 14, maxHeight: bodyMaxH, style: 'body', gap: 1.44 });
      if (bp) type.paint(bp, cx + padX, bodyTopY, isPeak ? T.ivory : T.paper, null, { x: cx + padX - 2, y: bodyTopY - 4, w: innerW + 4, h: bodyMaxH + 8 });

      if (heroStat) {
        const statTopY = Math.min(y + gridH - 86, Math.max(bodyTopY + (bp?.height || 0) + 12, y + gridH - 96));
        line(c, cx + padX, statTopY, cx + padX + innerW, statTopY, T.divider, 1);
        let statFontSize = 42;
        c.font = font(fonts.number, statFontSize, 800, T.ornament !== 'apple');
        if (c.measureText(heroStat).width > innerW) {
          statFontSize = 30;
          c.font = font(fonts.number, statFontSize, 800, T.ornament !== 'apple');
        }
        c.fillStyle = linear(c, cx + padX, statTopY + 12, cx + padX, statTopY + 58, T.accentStops);
        c.textBaseline = 'alphabetic';
        c.fillText(heroStat, cx + padX, statTopY + 56, innerW);
        // Clean slim proportion bar below stat (only when stat expresses a real percentage or fraction)
        const pctM = /(-?\d+(?:\.\d+)?)\s*%/.exec(heroStat);
        const fracM = !pctM ? /(-?\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)/.exec(heroStat) : null;
        const barRatio = pctM
          ? Math.max(0.05, Math.min(1, parseFloat(pctM[1]) / 100))
          : (fracM && parseFloat(fracM[2]) > 0 ? Math.max(0.05, Math.min(1, parseFloat(fracM[1]) / parseFloat(fracM[2]))) : null);
        if (barRatio != null) {
          const trackY = statTopY + 70;
          c.save();
          c.beginPath();
          c.roundRect(cx + padX, trackY, innerW, 6, 3);
          c.fillStyle = T.dark ? 'rgba(255,255,255,0.10)' : '#E5E5EA';
          c.fill();
          c.beginPath();
          c.roundRect(cx + padX, trackY, Math.round(innerW * barRatio), 6, 3);
          c.fillStyle = T.gold;
          c.fill();
          c.restore();
        }
      }
    });
    if (footerNote) {
      const fy = y + gridH + footGap;
      glass(c, x, fy, w, footH, false);
      const fp = type.fitSafe(footerNote, { width: w - 64, max: 24, min: 15, maxHeight: footH - 16, maxLines: 2, style: 'label', gap: 1.28 });
      if (fp) type.paint(fp, x + 32, fy + Math.round((footH - fp.height) / 2), T.ivory, w - 64, { x: x + 20, y: fy + 4, w: w - 40, h: footH - 8 });
    }
    return;
  }

  const colGap = 54;
  const colW = Math.floor((w - colGap) / 2);
  const leftX = x, rightX = x + colW + colGap;
  glass(c, leftX, y, colW, h, false);
  glass(c, rightX, y, colW, h, true);
  const mid = Math.ceil(groups.length / 2);
  const leftItems = groups.slice(0, mid);
  const rightItems = groups.slice(mid);
  const lp = type.fit(leftItems.join('\n\n'), { width: colW - 68, max: 30, min: 20, maxHeight: h - 72, style: 'body', gap: 1.52 });
  const rp = type.fit((rightItems.length ? rightItems : leftItems).join('\n\n'), { width: colW - 68, max: 30, min: 20, maxHeight: h - 72, style: 'label', gap: 1.52 });
  if (lp) type.paint(lp, leftX + 34, y + 36, T.paper);
  if (rp) type.paint(rp, rightX + 34, y + 36, T.ivory);
}

function drawMultiStatLandscape(c, type, fonts, stats, x, y, w, h) {
  const n = stats.length;
  const gap = 26;
  const cardW = Math.floor((w - gap * (n - 1)) / n);
  stats.forEach((st, idx) => {
    const cx = x + idx * (cardW + gap);
    glass(c, cx, y, cardW, h, idx === 0);
    const midX = cx + cardW / 2;
    const tokens = st.value.split(/([0-9０-９.,%％+xX$-]+)/u).filter(Boolean);
    let best = null;
    for (let s = 128; s >= 56; s -= 6) {
      let totalW = 0;
      const parts = tokens.map(tok => {
        const isNum = /^[0-9０-９.,%％+xX$-]+$/u.test(tok);
        const px = Math.round(s * (isNum ? 1.04 : 0.56));
        const f = font(isNum ? fonts.number : fonts.song, px, 700, isNum);
        c.font = f;
        const tw = c.measureText(tok).width;
        totalW += tw;
        return { tok, f, px, w: tw };
      });
      if (totalW <= cardW - 64) { best = { parts, totalW, h: Math.round(s * 1.1) }; break; }
    }
    const labelPlan = type.fit(st.label, { width: cardW - 64, max: 30, min: 21, maxHeight: 110, maxLines: 3, style: 'label', gap: 1.38 });
    const notePlan = st.note ? type.fit(st.note, { width: cardW - 64, max: 22, min: 17, maxHeight: 90, maxLines: 3, style: 'body', gap: 1.44 }) : null;
    const totalInner = (best ? best.h : 84) + 36 + (labelPlan ? labelPlan.height : 40) + (notePlan ? 14 + notePlan.height : 0);
    let curY = y + Math.max(40, Math.round((h - totalInner) / 2));

    if (best) {
      const base = curY + Math.round(best.h * 0.82);
      let dx = midX - best.totalW / 2;
      c.textBaseline = 'alphabetic';
      for (const part of best.parts) {
        c.font = part.f;
        c.fillStyle = linear(c, dx, base - part.px, dx, base + 8, T.accentStops);
        c.fillText(part.tok, dx, base);
        dx += part.w;
      }
      curY += best.h + 14;
    }
    line(c, midX - 42, curY, midX + 42, curY, T.gold, 2.4);
    curY += 22;
    if (labelPlan) {
      type.paint(labelPlan, cx + 32, curY, T.ivory, cardW - 64);
      curY += labelPlan.height + 12;
    }
    if (notePlan) {
      type.paint(notePlan, cx + 32, curY, T.paper, cardW - 64);
    }
  });
}

function drawCardsGridLandscape(c, type, fonts, groups, x, y, w, h) {
  const list = groups.slice(0, 4);
  const n = Math.max(1, list.length);
  const gap = 24;
  const cardW = Math.floor((w - gap * (n - 1)) / n);
  list.forEach((item, idx) => {
    const cx = x + idx * (cardW + gap);
    glass(c, cx, y, cardW, h, idx === 0);
    const padX = n >= 4 ? 22 : 28;
    const innerW = cardW - padX * 2;
    const numStr = String(idx + 1).padStart(2, '0');
    if (T.ornament === 'apple') {
      c.save();
      c.beginPath();
      c.roundRect(cx + padX, y + 28, 46, 32, 16);
      c.fillStyle = idx === 0 ? T.gold : T.gold + (T.dark ? '24' : '14');
      c.fill();
      c.restore();
      c.font = font(fonts.number, 20, 700, false);
      c.fillStyle = idx === 0 ? '#FFFFFF' : T.gold;
      c.textBaseline = 'middle';
      const nw = c.measureText(numStr).width;
      c.fillText(numStr, cx + padX + 23 - nw / 2, y + 44);
      drawAppleIconBadge(c, item, cx + cardW - padX - 38, y + 24, 38, idx === 0);
    } else {
      c.font = font(fonts.number, 48, 700, true);
      c.fillStyle = linear(c, cx + padX, y + 30, cx + padX, y + 84, T.accentStops);
      c.textBaseline = 'alphabetic';
      c.fillText(numStr, cx + padX, y + 76, innerW);
      line(c, cx + padX, y + 98, cx + padX + Math.min(92, innerW * 0.45), y + 98, T.gold, 2.4);
    }

    const [label, body] = groupLabel(item, false);
    let curY = T.ornament === 'apple' ? y + 82 : y + 122;
    if (label) {
      const titleMaxH = Math.min(110, Math.round(h * 0.28));
      const lp = type.fitSafe(label.replace(/[：:]$/u, ''), { width: innerW, max: n <= 3 ? 32 : 25, min: 15, maxHeight: titleMaxH, maxLines: 3, style: 'label', gap: 1.3 });
      if (lp) {
        type.paint(lp, cx + padX, curY, T.ivory, null, { x: cx + padX - 2, y: curY - 4, w: innerW + 4, h: titleMaxH + 8 });
        curY += lp.height + 14;
      }
    }
    const barReserve = T.ornament === 'apple' ? 32 : 0;
    const bodyMaxH = Math.max(70, y + h - curY - 24 - barReserve);
    const bp = type.fitSafe(body || item, { width: innerW, max: n <= 3 ? 28 : 22, min: 14, maxHeight: bodyMaxH, style: 'body', gap: 1.44 });
    if (bp) type.paint(bp, cx + padX, curY, label ? T.paper : T.ivory, null, { x: cx + padX - 2, y: curY - 4, w: innerW + 4, h: bodyMaxH + 8 });

    if (T.ornament === 'apple') {
      const barY = y + h - 30;
      const frac = Math.max(0.28, (idx + 1) / n);
      c.save();
      c.beginPath();
      c.roundRect(cx + padX, barY, innerW, 5, 2.5);
      c.fillStyle = T.dark ? 'rgba(255,255,255,0.10)' : '#E5E5EA';
      c.fill();
      c.beginPath();
      c.roundRect(cx + padX, barY, Math.round(innerW * frac), 5, 2.5);
      c.fillStyle = T.gold;
      c.fill();
      c.restore();
    }
  });
}

function drawDonutChartLandscape(c, type, fonts, donutSpec, x, y, w, h) {
  glass(c, x, y, w, h, true);
  const items = donutSpec.items.slice(0, 6);
  const slicePalette = T.ornament === 'apple'
    ? APPLE_CHART_PALETTE
    : T.dark
      ? [T.gold, '#60A5FA', '#34D399', '#F472B6', '#A78BFA', '#94A3B8']
      : [T.gold, '#2D6A57', '#1D4ED8', '#D97706', '#6D28D9', '#64748B'];

  const isWide = w > h * 1.15;
  const cx = isWide ? x + Math.round(w * 0.255) : x + Math.round(w * 0.5);
  const cy = isWide ? y + Math.round(h * 0.51) : y + Math.round(h * 0.34);
  const outerR = Math.min(isWide ? w * 0.20 : w * 0.30, isWide ? h * 0.41 : h * 0.27);
  const innerR = outerR * 0.57;
  const ringR = (outerR + innerR) / 2;
  const ringW = outerR - innerR;

  // Soft outer ambient halo
  c.save();
  c.fillStyle = radial(c, cx, cy, cx, cy, outerR * 1.32, [[0, T.gold + (T.dark ? '26' : '16')], [1, T.gold + '00']]);
  c.beginPath();
  c.arc(cx, cy, outerR * 1.32, 0, Math.PI * 2);
  c.fill();
  c.restore();

  // Subtle base ring track
  c.save();
  c.beginPath();
  c.arc(cx, cy, ringR, 0, Math.PI * 2);
  c.strokeStyle = T.dark ? '#FFFFFF12' : '#0000000C';
  c.lineWidth = ringW;
  c.stroke();
  c.restore();

  // Draw crisp segmented arcs with breathing gap
  const gapAngle = items.length > 1 ? 0.026 : 0;
  let startAngle = -Math.PI / 2;
  items.forEach((it, idx) => {
    const sweep = Math.max(0.04, it.share * Math.PI * 2 - gapAngle);
    const endAngle = startAngle + sweep;
    c.save();
    c.beginPath();
    c.arc(cx, cy, ringR, startAngle, endAngle);
    c.strokeStyle = slicePalette[idx % slicePalette.length];
    c.lineWidth = ringW;
    c.lineCap = 'butt';
    c.stroke();
    c.restore();
    startAngle += it.share * Math.PI * 2;
  });

  // Inner circle accent rule & hero center readout (top item share)
  c.save();
  c.beginPath();
  c.arc(cx, cy, innerR - 8, 0, Math.PI * 2);
  c.strokeStyle = T.divider;
  c.lineWidth = 1.2;
  c.stroke();
  c.restore();

  const heroVal = donutSpec.top?.pctLabel || '100%';
  const heroLabel = (donutSpec.top?.label || '').slice(0, 10);
  c.font = font(fonts.number, Math.round(innerR * 0.56), 700, true);
  c.textBaseline = 'alphabetic';
  const hvw = c.measureText(heroVal).width;
  c.fillStyle = linear(c, cx - hvw / 2, cy - innerR * 0.4, cx - hvw / 2, cy + 12, T.accentStops);
  c.fillText(heroVal, cx - hvw / 2, cy + Math.round(innerR * 0.14));
  if (heroLabel) {
    c.font = font(fonts.song, Math.max(18, Math.round(innerR * 0.22)), 600, false);
    c.fillStyle = T.paper;
    const hlw = Math.min(innerR * 1.55, c.measureText(heroLabel).width);
    c.fillText(heroLabel, cx - hlw / 2, cy + Math.round(innerR * 0.46), innerR * 1.55);
  }

  // Right-side (or bottom for portrait) structured legend & proportion bars
  const legX = isWide ? x + Math.round(w * 0.49) : x + 44;
  const legY = isWide ? y + 40 : y + Math.round(h * 0.63);
  const legW = isWide ? x + w - legX - 48 : w - 88;
  const legH = isWide ? h - 80 : y + h - legY - 32;
  if (isWide) line(c, legX - 30, y + 36, legX - 30, y + h - 36, T.divider, 1.2);

  const rowH = Math.min(104, Math.floor(legH / items.length));
  const startY = legY + Math.max(0, Math.round((legH - rowH * items.length) / 2));

  items.forEach((it, idx) => {
    const ry = startY + idx * rowH;
    const color = slicePalette[idx % slicePalette.length];
    if (idx > 0) line(c, legX, ry - 4, legX + legW, ry - 4, T.divider, 0.8);

    // Color swatch dot
    dot(c, legX + 12, ry + Math.round(rowH * 0.36), 9, color);

    // Label
    c.font = font(fonts.song, isWide ? 25 : 22, idx === 0 ? 700 : 600, false);
    c.fillStyle = idx === 0 ? T.ivory : T.paper;
    c.textBaseline = 'alphabetic';
    const maxLabelW = legW - 220;
    c.fillText(it.label, legX + 34, ry + Math.round(rowH * 0.44), Math.max(120, maxLabelW));

    // Share & exact value right-aligned
    const metricTxt = donutSpec.allPct ? it.rawValue : `${it.rawValue}  ·  ${it.pctLabel}`;
    c.font = font(fonts.number, isWide ? 26 : 23, 700, true);
    c.fillStyle = idx === 0 ? T.gold : T.ivory;
    const mw = c.measureText(metricTxt).width;
    c.fillText(metricTxt, legX + legW - mw, ry + Math.round(rowH * 0.44));

    // Mini proportional bar track under row
    const barY = ry + Math.round(rowH * 0.62);
    const barH = 9;
    c.save();
    c.beginPath();
    c.roundRect(legX + 34, barY, legW - 34, barH, barH / 2);
    c.fillStyle = T.dark ? '#FFFFFF14' : '#00000010';
    c.fill();
    c.beginPath();
    c.roundRect(legX + 34, barY, Math.max(14, (legW - 34) * it.share), barH, barH / 2);
    c.fillStyle = color;
    c.fill();
    c.restore();

    if (it.note && rowH >= 74) {
      c.font = font(fonts.song, 17, 400, false);
      c.fillStyle = T.mutedMark;
      c.fillText(it.note, legX + 34, barY + 26, legW - 40);
    }
  });
}

function drawFlowDiagramLandscape(c, type, fonts, flowSpec, x, y, w, h) {
  const nodes = flowSpec.nodes.slice(0, 5);
  const n = nodes.length;
  const arrowGap = n >= 5 ? 34 : 46;
  const cardW = Math.floor((w - arrowGap * (n - 1)) / n);
  const midY = y + Math.round(h / 2);

  nodes.forEach((node, idx) => {
    const cx = x + idx * (cardW + arrowGap);
    const isEndpoint = idx === 0 || idx === n - 1;
    glass(c, cx, y, cardW, h, isEndpoint);

    // Top accent bar on each stage
    c.save();
    c.fillStyle = isEndpoint ? linear(c, cx, y, cx + cardW, y, T.accentStops) : T.divider;
    c.beginPath();
    c.roundRect(cx + 22, y + 18, Math.min(82, cardW - 44), 5, 2.5);
    c.fill();
    c.restore();

    const padX = n >= 4 ? 22 : 28;
    const innerW = cardW - padX * 2;

    // Stage tag badge
    c.font = font(fonts.number, n >= 4 ? 36 : 44, 700, true);
    c.fillStyle = isEndpoint ? linear(c, cx + padX, y + 40, cx + padX, y + 88, T.accentStops) : T.mutedMark;
    c.textBaseline = 'alphabetic';
    c.fillText(node.tag, cx + padX, y + (n >= 4 ? 74 : 84), innerW);

    // Title & detail
    let curY = y + (n >= 4 ? 98 : 112);
    const titleMaxH = Math.round(h * 0.34);
    const titlePlan = type.fitSafe(node.title, {
      width: innerW,
      max: n <= 3 ? 34 : 26,
      min: 15,
      maxHeight: titleMaxH,
      maxLines: 3,
      style: 'label',
      gap: 1.32,
      accent: accentsFor(node.title),
    });
    if (titlePlan) {
      type.paint(titlePlan, cx + padX, curY, T.ivory, null, { x: cx + padX - 2, y: curY - 4, w: innerW + 4, h: titleMaxH + 8 });
      curY += titlePlan.height + 16;
    }
    if (node.detail) {
      line(c, cx + padX, curY, cx + padX + Math.min(68, innerW * 0.4), curY, isEndpoint ? T.gold + '99' : T.divider, 1.8);
      curY += 18;
      const detailMaxH = Math.max(60, y + h - curY - 20);
      const detailPlan = type.fitSafe(node.detail, {
        width: innerW,
        max: n <= 3 ? 25 : 21,
        min: 13,
        maxHeight: detailMaxH,
        maxLines: 6,
        style: 'body',
        gap: 1.44,
      });
      if (detailPlan) type.paint(detailPlan, cx + padX, curY, T.paper, null, { x: cx + padX - 2, y: curY - 4, w: innerW + 4, h: detailMaxH + 8 });
    }

    // Directional vector arrow connector to next node
    if (idx < n - 1) {
      const ax1 = cx + cardW + 6;
      const ax2 = cx + cardW + arrowGap - 8;
      line(c, ax1, midY, ax2 - 4, midY, T.gold, 3);
      c.save();
      c.fillStyle = T.gold;
      c.beginPath();
      c.moveTo(ax2 + 2, midY);
      c.lineTo(ax2 - 11, midY - 8);
      c.lineTo(ax2 - 11, midY + 8);
      c.closePath();
      c.fill();
      c.restore();
    }
  });
}

function drawQuoteCardLandscape(c, type, fonts, quoteSpec, x, y, w, h) {
  glass(c, x, y, w, h, true);
  // Subtle left editorial accent rule
  c.save();
  c.fillStyle = linear(c, x + 48, y + 48, x + 48, y + h - 48, T.accentStops);
  c.beginPath();
  c.roundRect(x + 48, y + 46, 6, h - 92, 3);
  c.fill();
  c.restore();

  // Giant translucent editorial opening quote mark
  c.save();
  c.font = font(fonts.song, 190, 700, false);
  c.fillStyle = T.gold + (T.dark ? '26' : '22');
  c.textBaseline = 'alphabetic';
  c.fillText('“', x + 76, y + 172);
  c.restore();

  const innerX = x + 110;
  const innerW = w - 178;
  const hasTakeaway = !!quoteSpec.takeaway;
  const quoteMaxH = Math.round(h * (hasTakeaway ? 0.54 : 0.66));
  const quotePlan = type.fit(quoteSpec.quote, {
    width: innerW,
    max: 44,
    min: 24,
    maxHeight: quoteMaxH,
    maxLines: 5,
    style: 'title',
    gap: 1.42,
    accent: accentsFor(quoteSpec.quote),
  }) || planText(type, quoteSpec.quote.slice(0, 120), innerW, 28, 'title', 1.4);

  const attrH = quoteSpec.attribution ? 44 : 0;
  const takePlan = hasTakeaway
    ? type.fit(quoteSpec.takeaway, { width: innerW, max: 24, min: 18, maxHeight: 74, maxLines: 2, style: 'body', gap: 1.44 })
    : null;
  const totalBlockH = (quotePlan ? quotePlan.height : 80) + (attrH ? 28 + attrH : 0) + (takePlan ? 22 + takePlan.height : 0);
  let curY = y + Math.max(46, Math.round((h - totalBlockH) / 2));

  if (quotePlan) {
    type.paint(quotePlan, innerX, curY, T.ivory);
    curY += quotePlan.height + 24;
  }
  if (quoteSpec.attribution) {
    line(c, innerX, curY, innerX + 76, curY, T.gold, 2.4);
    c.font = font(fonts.song, 25, 600, false);
    c.fillStyle = T.gold;
    c.textBaseline = 'middle';
    c.fillText(`——  ${quoteSpec.attribution}`, innerX + 94, curY, innerW - 94);
    curY += 38;
  }
  if (takePlan) {
    line(c, innerX, curY - 4, innerX + innerW, curY - 4, T.divider, 1);
    type.paint(takePlan, innerX, curY + 12, T.paper);
  }
}

async function renderLandscapeEditorial(note, page, { aiArtImage, mediaImage, mediaImageB, brandMark, fonts, folio, pageIndex, totalPages, scaleFactor = 1, alignCenter = false, showDecor = true, outW = 1656, outH = 932 }) {
  const canvas = createCanvas(outW, outH);
  const c = canvas.getContext('2d');
  const type = typeEngine(c, fonts, { scaleFactor });
  drawPanoramicBg(c, outW, outH, showDecor);

  const pad = 74;
  const fullW = outW - pad * 2;
  if (showDecor) {
    c.font = font(fonts.number, T.ornament === 'apple' ? 32 : 38, T.ornament === 'apple' ? 700 : 400, T.ornament !== 'apple');
    c.textBaseline = 'alphabetic';
    const fw = c.measureText(folio).width;
    c.fillStyle = T.ornament === 'apple' ? T.mutedMark : T.ivory;
    c.fillText(folio, outW - pad - fw, 78);
    if (T.ornament !== 'apple') line(c, outW - pad - fw, 94, outW - pad, 94, T.gold, 2.4);
  }

  const layout = nativeLayout(note, page);
  const heading = String(page.heading || note.title || '').replace(/\r\n?/g, '\n');
  const copy = String(page.copy || '').replace(/\r\n?/g, '\n');
  const groups = copyGroups(copy, layout);

  // Dual-Layer Apple Bento Synthesis: Left crisp structured Bento typography + Right squircle AI Studio artwork
  if (aiArtImage && !mediaImage) {
    const artW = Math.round(fullW * 0.44);
    const artX = outW - pad - artW;
    const artY = 104;
    const artH = outH - 188;
    drawSquircleArtTile(c, aiArtImage, artX, artY, artW, artH, 28);

    const leftW = fullW - artW - 44;
    let curY = 56;
    if (showDecor) {
      drawKickerPill(c, fonts, pageIndex === 0 ? 'COVER · 主题主视觉' : 'INSIGHT · 深度图解', pad, curY);
      curY += 50;
    }
    const headPlan = type.fit(heading, { width: leftW, max: 52, min: 30, maxHeight: 196, maxLines: 3, style: 'title', gap: 1.22, accent: accentsFor(heading) })
      || planText(type, heading.slice(0, 38), leftW, 34, 'title', 1.22);
    if (headPlan) {
      type.paint(headPlan, pad, curY, T.ivory, alignCenter ? leftW : null);
      curY += headPlan.height + 16;
    }
    flourish(c, pad, curY, Math.min(180, leftW * 0.45));
    curY += 28;
    const listGroups = groups.slice(0, 4);
    const cardH = Math.max(120, outH - 96 - curY);
    if (listGroups.length) {
      glass(c, pad, curY, leftW, cardH, false);
      const padX = 28;
      const items = flow(type, listGroups, leftW - padX * 2 - 54, 24, { labels: true, title: 26, gap: 1.42 });
      if (items) {
        const availH = cardH - 36;
        const rowH = availH / items.length;
        items.forEach((it, idx) => {
          const ry = curY + 18 + idx * rowH;
          if (idx > 0) line(c, pad + padX, ry, pad + leftW - padX, ry, T.divider, 0.9);
          drawAppleIconBadge(c, listGroups[idx], pad + padX, ry + Math.round((rowH - 38) / 2), 38, idx === 0);
          paintFlow(type, it, pad + padX + 54, ry + Math.round((rowH - it.height) / 2), T.ivory);
        });
      } else {
        const bp = type.fit(listGroups.join('\n\n'), { width: leftW - padX * 2, max: 26, min: 19, maxHeight: cardH - 48, style: 'body', gap: 1.46 });
        if (bp) type.paint(bp, pad + padX, curY + 24, T.paper);
      }
    }
    drawFooterBar(c, fonts, pageIndex, totalPages, brandMark, outW, outH - 48, showDecor);
    return canvas.encode('png');
  }

  // Photo-Editorial landscape layouts (showcase / device-frame / split / annotate / compare)
  if (mediaImage) {
    const photoStyle = page.photoStyle || 'showcase';
    if (photoStyle === 'compare' && mediaImageB) {
      const headPlan = type.fit(heading, { width: fullW - 140, max: 48, min: 30, maxHeight: 100, maxLines: 2, style: 'title', gap: 1.2, accent: accentsFor(heading) })
        || planText(type, heading.slice(0, 42), fullW - 140, 34, 'title', 1.2);
      if (headPlan) type.paint(headPlan, pad, 56, T.ivory, alignCenter ? fullW - 140 : null);
      const topY = 56 + (headPlan ? headPlan.height : 60) + 22;
      const compH = outH - topY - 102;
      const gap = 28;
      const colW = Math.floor((fullW - gap) / 2);
      const labels = Array.isArray(page.photoLabels) && page.photoLabels.length >= 2 ? page.photoLabels : ['优化前 · BEFORE', '优化后 · AFTER'];
      drawFramedMedia(c, mediaImage, pad, topY, colW, compH, { pad: 12 });
      drawBadgePill(c, fonts, labels[0] || 'BEFORE', pad + 24, topY + 24, 'rgba(15,23,42,0.82)', '#F8FAFC');
      drawFramedMedia(c, mediaImageB, pad + colW + gap, topY, colW, compH, { pad: 12 });
      drawBadgePill(c, fonts, labels[1] || 'AFTER', pad + colW + gap + 24, topY + 24, T.gold, T.dark ? '#111214' : '#FFFFFF');
      drawFooterBar(c, fonts, pageIndex, totalPages, brandMark, outW, outH - 50, showDecor);
      return canvas.encode('png');
    }
    const leftW = photoStyle === 'annotate' ? 540 : 630;
    const rightX = pad + leftW + 48, rightW = outW - pad - rightX;
    const headPlan = type.fit(heading, { width: leftW, max: 62, min: 34, maxHeight: 310, maxLines: 4, style: 'title', gap: 1.24, accent: accentsFor(heading) })
      || planText(type, heading.slice(0, 36), leftW, 38, 'title', 1.24);
    if (headPlan) type.paint(headPlan, pad, 132, T.ivory, alignCenter ? leftW : null);
    const ruleY = 132 + (headPlan ? headPlan.height : 120) + 26;
    rule(c, pad, ruleY, leftW * 0.78);
    if (photoStyle === 'device-frame') {
      drawDeviceFramedMedia(c, fonts, mediaImage, rightX, 118, rightW, outH - 232, brandMark || heading);
    } else if (photoStyle === 'annotate') {
      drawAnnotatedMedia(c, fonts, mediaImage, rightX, 118, rightW, outH - 232, page.photoCallout);
    } else {
      drawFramedMedia(c, mediaImage, rightX, 128, rightW, outH - 252);
    }
    if (groups.length) {
      const sub = type.fit(groups.slice(0, 4).join('\n'), { width: leftW, max: 30, min: 21, maxHeight: outH - ruleY - 118, style: 'body', gap: 1.48 });
      if (sub) type.paint(sub, pad, ruleY + 32, T.paper);
    }
    drawFooterBar(c, fonts, pageIndex, totalPages, brandMark, outW, outH - 56, showDecor);
    return canvas.encode('png');
  }

  // Full-width publication-grade chart/diagram header band
  const chartSeries = (layout === 'bar' || layout === 'trend') ? parseChartSeries(copy) : null;
  const donutSeries = layout === 'donut' ? parseDonutSeries(copy) : null;
  const flowSpec = layout === 'flow' ? parseFlowSteps(copy) : null;
  const quoteSpec = layout === 'quote' ? parseQuoteCard(copy, heading) : null;
  const timelineNodes = (layout === 'timeline' || layout === 'steps') ? parseTimelineItems(copy) : null;
  const multiStats = layout === 'stat' ? parseMultiStats(copy) : null;
  const tableSpec = layout === 'table' ? parseTableRows(copy, groups) : null;

  const kickerMap = {
    bar: 'DATA CHART · 数据条形图',
    trend: 'TREND CURVE · 趋势折线图',
    donut: 'SHARE · 占比环形图',
    flow: 'FLOW · 因果机制链路',
    quote: 'QUOTE · 核心证言金句',
    timeline: 'TIMELINE · 演进时间线',
    steps: 'PROCESS · 关键节点',
    table: 'MATRIX · 结构对比表',
    stat: 'KEY METRICS · 核心指标',
    comparison: 'COMPARISON · 双栏对照',
    cards: 'FRAMEWORK · 核心结构',
    editorial: 'INSIGHT · 深度拆解',
  };
  let headerY = 50;
  if (showDecor) {
    drawKickerPill(c, fonts, kickerMap[layout] || 'INFOGRAPHIC · 信息图解', pad, headerY);
    headerY += 48;
  }
  const headMaxW = fullW - 140;
  const headPlan = type.fitSafe(heading, { width: headMaxW, max: 50, min: 26, maxHeight: 132, maxLines: 2, style: 'title', gap: 1.22, accent: accentsFor(heading) });
  if (headPlan) {
    type.paint(headPlan, pad, headerY, T.ivory, alignCenter ? headMaxW : null, { x: pad - 4, y: headerY - 4, w: headMaxW + 8, h: 136 });
    headerY += headPlan.height + 16;
  } else {
    headerY += 68;
  }
  rule(c, pad, headerY, fullW);

  const stageY = headerY + 24;
  const stageH = Math.max(380, outH - 94 - stageY);

  if (layout === 'bar' && chartSeries) {
    drawBarChartBox(c, type, fonts, chartSeries, pad, stageY, fullW, stageH);
  } else if (layout === 'trend' && chartSeries && chartSeries.items.length >= 3) {
    drawTrendChartBox(c, type, fonts, chartSeries, pad, stageY, fullW, stageH);
  } else if (layout === 'donut' && donutSeries) {
    drawDonutChartLandscape(c, type, fonts, donutSeries, pad, stageY, fullW, stageH);
  } else if (layout === 'flow' && flowSpec) {
    drawFlowDiagramLandscape(c, type, fonts, flowSpec, pad, stageY, fullW, stageH);
  } else if (layout === 'quote' && quoteSpec) {
    drawQuoteCardLandscape(c, type, fonts, quoteSpec, pad, stageY, fullW, stageH);
  } else if ((layout === 'timeline' || layout === 'steps') && timelineNodes && timelineNodes.length >= 2) {
    drawTimelineLandscape(c, type, fonts, timelineNodes, pad, stageY, fullW, stageH);
  } else if (layout === 'comparison') {
    drawComparisonLandscape(c, type, fonts, copy, groups, pad, stageY, fullW, stageH, heading);
  } else if (layout === 'table' && tableSpec) {
    glass(c, pad, stageY, fullW, stageH, true);
    const { colCount, hasHeader, rows } = tableSpec;
    const colFracs = colCount === 4 ? [0.20, 0.27, 0.27, 0.26] : colCount === 3 ? [0.24, 0.38, 0.38] : [0.32, 0.68];
    const colWs = colFracs.map(f => Math.round(fullW * f));
    colWs[colCount - 1] = fullW - colWs.slice(0, colCount - 1).reduce((a, b) => a + b, 0);
    const colXs = [];
    for (let ci = 0, cx = pad; ci < colCount; ci++) { colXs.push(cx); cx += colWs[ci]; }
    const rowH = Math.floor(stageH / rows.length);
    for (let ci = 1; ci < colCount; ci++) line(c, colXs[ci], stageY + 14, colXs[ci], stageY + stageH - 14, T.divider, 1.1);
    rows.forEach((row, ri) => {
      const ry = stageY + ri * rowH;
      const isHead = hasHeader && ri === 0;
      if (isHead) {
        c.fillStyle = T.dark ? T.gold + '26' : T.gold + '18';
        c.fillRect(pad + 2, ry + 2, fullW - 4, rowH - 2);
      } else if (ri > 0) {
        if ((ri - (hasHeader ? 1 : 0)) % 2 === 1) {
          c.fillStyle = T.dark ? '#FFFFFF07' : '#00000005';
          c.fillRect(pad + 2, ry, fullW - 4, rowH);
        }
        line(c, pad + 18, ry, pad + fullW - 18, ry, hasHeader && ri === 1 ? T.gold + '99' : T.divider, hasHeader && ri === 1 ? 1.8 : 1);
      }
      row.forEach((cell, ci) => {
        const cellW = Math.max(90, colWs[ci] - 44);
        const plan = type.fitSafe(cell, { width: cellW, max: isHead ? 28 : 26, min: 13, maxHeight: Math.max(30, rowH - 14), style: (isHead || ci === 0) ? 'label' : 'body', gap: 1.32, accent: null });
        if (plan) type.paint(plan, colXs[ci] + 22, ry + (rowH - plan.height) / 2, isHead ? (ci === colCount - 1 && colCount >= 3 ? T.gold : T.ivory) : (ci === 0 ? T.ivory : T.paper), null, { x: colXs[ci] + 14, y: ry + 4, w: Math.max(60, colWs[ci] - 28), h: Math.max(24, rowH - 8) });
      });
    });
  } else if (layout === 'stat' && multiStats) {
    drawMultiStatLandscape(c, type, fonts, multiStats, pad, stageY, fullW, stageH);
  } else if (layout === 'stat' && extractStatHero(heading, groups)) {
    const hero = extractStatHero(heading, groups);
    const hasDetails = hero.details.length > 0;
    const leftW = hasDetails ? Math.round(fullW * 0.56) : fullW;
    glass(c, pad, stageY, leftW, stageH, true);
    const statCx = pad + leftW / 2;
    const statTokens = hero.stat.split(/([0-9０-９.,%％+xX]+)/u).filter(Boolean);
    let best = null;
    for (let s = 176; s >= 84; s -= 8) {
      let totalW = 0;
      const parts = statTokens.map(tok => {
        const isNum = /^[0-9０-９.,%％+xX]+$/u.test(tok);
        const px = Math.round(s * (isNum ? 1.06 : 0.62));
        const f = font(isNum ? fonts.number : fonts.song, px, 700, isNum);
        c.font = f;
        const w = c.measureText(tok).width;
        totalW += w;
        return { tok, f, px, w };
      });
      if (totalW <= leftW - 96) { best = { parts, totalW, h: Math.round(s * 1.12) }; break; }
    }
    if (best) {
      const cap = hero.caption
        ? type.fit(hero.caption, { width: leftW - 96, max: 32, min: 22, maxHeight: 150, maxLines: 3, style: 'label', gap: 1.4 })
        : null;
      const innerH = best.h + (cap ? 56 + cap.height : 0);
      const startY = stageY + Math.round((stageH - innerH) / 2);
      const base = startY + Math.round(best.h * 0.82);
      c.save();
      c.fillStyle = radial(c, statCx, startY + best.h * 0.45, statCx, startY + best.h * 0.45, 310, [[0, T.gold + (T.dark ? '32' : '1E')], [1, T.gold + '00']]);
      c.fillRect(pad + 16, stageY + 16, leftW - 32, stageH - 32);
      c.restore();
      let dx = statCx - best.totalW / 2;
      c.textBaseline = 'alphabetic';
      for (const part of best.parts) {
        c.font = part.f;
        c.fillStyle = linear(c, dx, base - part.px, dx, base + 8, T.accentStops);
        c.fillText(part.tok, dx, base);
        dx += part.w;
      }
      if (cap) {
        line(c, statCx - 64, base + 32, statCx + 64, base + 32, T.gold, 2.6);
        type.paint(cap, pad + 48, base + 54, T.ivory, leftW - 96);
      }
    }
    if (hasDetails) {
      const rx = pad + leftW + 26, rw = fullW - leftW - 26;
      glass(c, rx, stageY, rw, stageH, false);
      const items = flow(type, hero.details.slice(0, 4), rw - 104, 28, { labels: true, steps: false, title: 30, gap: 1.46 });
      if (items && items.reduce((s, it) => s + it.height + 24, 0) <= stageH - 72) {
        const totalH = items.reduce((s, it) => s + it.height + 24, 0) - 24;
        let curY = stageY + Math.max(36, (stageH - totalH) / 2);
        items.forEach((it, idx) => {
          mark(c, rx + 40, curY + Math.min(22, it.height / 2), idx === 0 ? 'diamond' : 'circle', idx === 0 ? T.gold : T.mutedMark);
          paintFlow(type, it, rx + 70, curY, T.ivory);
          curY += it.height + 24;
        });
      } else {
        const dp = type.fit(hero.details.slice(0, 4).join('\n\n'), { width: rw - 72, max: 28, min: 20, maxHeight: stageH - 72, style: 'body', gap: 1.5 });
        if (dp) type.paint(dp, rx + 36, stageY + 38, T.paper);
      }
    }
  } else if (groups.length >= 2 && groups.length <= 4) {
    drawCardsGridLandscape(c, type, fonts, groups, pad, stageY, fullW, stageH);
  } else {
    glass(c, pad, stageY, fullW, stageH, true);
    const bodyText = groups.length ? groups.slice(0, 5).join('\n\n') : (note.digest || note.idea || '');
    const bodyPlan = type.fit(bodyText, { width: fullW - 96, max: 34, min: 22, maxHeight: stageH - 76, style: 'body', gap: 1.52 })
      || planText(type, bodyText.slice(0, 180), fullW - 96, 24, 'body', 1.48);
    if (bodyPlan) type.paint(bodyPlan, pad + 48, stageY + Math.max(38, (stageH - bodyPlan.height) / 2), T.ivory);
  }
  drawFooterBar(c, fonts, pageIndex, totalPages, brandMark, outW, outH - 50, showDecor);
  return canvas.encode('png');
}

export async function renderEditorialPage(note, page, options = {}) {
  const pageIndex = note.pages?.findIndex(item => item.id === page.id) ?? -1;
  const paletteInfo = resolveWeChatFigurePalette(note, pageIndex);
  const totalPages = Math.max(1, note.pages?.length || 1);
  const folio = `${Math.max(0, pageIndex) + 1}/${totalPages}`;
  const brandMark = options.brandMark ?? note.design?.brandMark ?? '';
  const isWeChat = note?.platform === 'wechat';
  const rawRatio = note.design?.aspectRatio || (isWeChat ? '2.35:1' : '3:4');
  // For WeChat: page 0 uses 2.35:1 or 16:9 cover; inline figures (index >= 1) use wechatFigureRatio (4:3 or 16:9).
  const ratio = isWeChat ? resolveWeChatPageRatio(note, pageIndex) : rawRatio;

  // Route B: AI-authored bespoke minimalist SVG composition for Xiaohongshu slides & WeChat covers/figures
  if (page?.svgArt && (!page.template || page.template === 'auto' || page.template === 'ai-svg')) {
    const dim = aspectDimensions(ratio);
    const cleanSvg = sanitizeSceneSvg(page.svgArt, { width: dim.width, height: dim.height });
    if (cleanSvg) {
      try {
        const svgImg = await loadImage(Buffer.from(cleanSvg, 'utf8'));
        const canvas = createCanvas(dim.width, dim.height);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = paletteInfo.bg || '#F5F2EB';
        ctx.fillRect(0, 0, dim.width, dim.height);
        const scale = Math.min(dim.width / Math.max(1, svgImg.width), dim.height / Math.max(1, svgImg.height));
        const dw = Math.round(svgImg.width * scale);
        const dh = Math.round(svgImg.height * scale);
        ctx.drawImage(svgImg, Math.round((dim.width - dw) / 2), Math.round((dim.height - dh) / 2), dw, dh);
        return canvas.encode('png');
      } catch {
        // Fallback seamlessly to Route A pure-code editorial layout
      }
    }
  }

  // Decode raster inputs BEFORE setting module-level theme T so concurrent async calls never interleave across awaits.
  const aiArtImage = options.aiArtBytes ? await loadImage(options.aiArtBytes) : null;
  const mediaImage = options.mediaBytes ? await loadImage(options.mediaBytes) : null;
  const mediaImageB = options.mediaBytesB ? await loadImage(options.mediaBytesB) : null;
  T = paletteInfo.custom ? deriveCustomTheme(paletteInfo) : (THEMES[paletteInfo.preset.id] || THEMES['obsidian-gold']);
  const fonts = selectFonts(T);

  const scaleFactor = note.design?.fontScale === 'compact' ? 0.88 : note.design?.fontScale === 'large' ? 1.12 : 1;
  const alignCenter = note.design?.align === 'center';
  const showDecor = note.design?.showDecor !== false;
  const pageRole = inferVisualRole(page, Math.max(0, pageIndex), note?.platform);

  if (pageRole === 'atmosphere' && !String(page.copy || '').trim()) {
    const dim = aspectDimensions(ratio);
    const canvas = createCanvas(dim.width, dim.height);
    const c = canvas.getContext('2d');
    c.fillStyle = linear(c, 0, 0, dim.width, dim.height, T.bgStops);
    c.fillRect(0, 0, dim.width, dim.height);
    grain(c, T.dark ? 0.42 : 0.24);
    const padX = Math.round(dim.width * 0.08);
    const padY = Math.round(dim.height * 0.09);
    const frameW = dim.width - padX * 2;
    const captionLine = String(page.caption || page.heading || '').trim().slice(0, 32);
    const frameH = dim.height - padY * 2 - (captionLine ? 56 : 0);
    const focalImg = aiArtImage || mediaImage;
    if (focalImg) {
      drawSquircleArtTile(c, focalImg, padX, padY, frameW, frameH, 22);
    } else {
      c.save();
      c.strokeStyle = T.divider || T.gold;
      c.lineWidth = 1.5;
      c.beginPath();
      c.roundRect(padX, padY, frameW, frameH, 22);
      c.stroke();
      const cx = Math.round(dim.width / 2);
      const cy = Math.round(padY + frameH / 2);
      const rad = Math.round(Math.min(frameW, frameH) * 0.24);
      c.strokeStyle = T.gold;
      c.lineWidth = 2;
      c.beginPath(); c.arc(cx, cy, rad, 0, Math.PI * 2); c.stroke();
      c.globalAlpha = 0.25;
      c.beginPath(); c.arc(cx, cy, Math.round(rad * 0.62), 0, Math.PI * 2); c.stroke();
      c.globalAlpha = 1;
      const hintText = String(page.imagePrompt || page.caption || 'Editorial Atmosphere Plate').trim().slice(0, 44);
      c.fillStyle = T.mutedMark || T.paper;
      c.font = font(fonts.sans, 24, 500, false);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(hintText, cx, cy);
      c.restore();
    }
    if (captionLine) {
      c.save();
      c.fillStyle = T.mutedMark || T.paper;
      c.font = font(fonts.sans, 24, 500, false);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(`▲ ${captionLine}`, Math.round(dim.width / 2), dim.height - Math.round(padY * 0.55));
      c.restore();
    }
    return canvas.encode('png');
  }

  if (ratio === '2.35:1') {
    return renderWeChatCoverEditorial(note, page, { aiArtImage, mediaImage, brandMark, fonts, scaleFactor, showDecor });
  }
  if (ratio === '16:9' || ratio === '4:3') {
    const dim = aspectDimensions(ratio);
    return renderLandscapeEditorial(note, page, { aiArtImage, mediaImage, mediaImageB, brandMark, fonts, folio, pageIndex, totalPages, scaleFactor, alignCenter, showDecor, outW: dim.width, outH: dim.height });
  }

  const canvas = createCanvas(W, H);
  const c = canvas.getContext('2d');
  const type = typeEngine(c, fonts, { scaleFactor });
  const layout = nativeLayout(note, page), cover = layout === 'cover';
  const heading = String(page.heading ?? '').replace(/\r\n?/g, '\n');
  const copy = String(page.copy ?? '').replace(/\r\n?/g, '\n');
  background(c, cover, showDecor);

  if (showDecor) {
    const pNum = String(Math.max(0, pageIndex) + 1).padStart(2, '0');
    const pTot = String(totalPages).padStart(2, '0');
    if (T.id === 'klein-gallery') {
      // Crisp white folio inside the solid Klein Blue exhibition top banner
      c.font = font(fonts.number, 42, 700, false);
      c.textBaseline = 'middle';
      const txt = `${pNum} / ${pTot}`;
      const tw = c.measureText(txt).width;
      c.fillStyle = '#FFFFFF';
      c.fillText(txt, R - tw, 43);
    } else if (T.id === 'ft-salmon') {
      // Broadsheet newspaper issue/folio dateline
      c.font = font(fonts.number, 28, 700, false);
      c.textBaseline = 'alphabetic';
      const txt = `NO. ${pNum}  |  ${pTot}`;
      const tw = c.measureText(txt).width;
      c.fillStyle = T.ivory;
      c.fillText(txt, R - tw, 88);
    } else if (T.id === 'monocle-olive') {
      // Circular burnished-brass medallion in upper right
      const cx = R - 46, cy = 82, rad = 34;
      c.save();
      c.beginPath(); c.arc(cx, cy, rad, 0, Math.PI * 2);
      c.fillStyle = '#D8AE5E24'; c.fill();
      c.strokeStyle = T.gold; c.lineWidth = 2; c.stroke();
      c.font = font(fonts.number, 24, 700, false);
      c.fillStyle = T.gold; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(`${pNum}/${pTot}`, cx, cy);
      c.restore();
    } else if (T.id === 'bordeaux-velvet') {
      // Rounded-square diagonal rose-gold badge
      const bx = R - 96, by = 56, bw = 96, bh = 62;
      c.save();
      c.strokeStyle = T.gold; c.lineWidth = 1.8;
      c.beginPath(); c.roundRect(bx, by, bw, bh, 12); c.stroke();
      c.font = font(fonts.number, 24, 600, false);
      c.fillStyle = T.ivory; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(`${pNum}/${pTot}`, bx + bw / 2, by + bh / 2);
      c.restore();
    } else if (T.id === 'swiss-grid' || T.id === 'slate-bauhaus' || T.id === 'cobalt-neon' || T.ornament === 'apple') {
      // Bold geometric non-italic sans numeral
      c.font = font(fonts.number, 56, 800, false);
      c.textBaseline = 'alphabetic';
      const fw = c.measureText(pNum).width;
      c.fillStyle = (T.id === 'swiss-grid' || T.ornament === 'apple') ? T.ivory : T.gold;
      c.fillText(pNum, R - fw, 104);
    } else {
      c.font = font(fonts.number, 54, 400, true);
      c.textBaseline = 'alphabetic';
      const folioWidth = c.measureText(folio).width;
      c.fillStyle = T.ivory;
      c.fillText(folio, R - folioWidth, 95);
      line(c, R - folioWidth - 1, 119, R, 119, T.gold, 2.8);
    }
    if (T.id === 'kyoto-washi') {
      // Vertical indigo craft pillar beside the headline
      c.fillStyle = T.gold;
      c.fillRect(L - 22, 136, 12, cover ? 168 : 138);
    } else if (T.id === 'celadon-ink' && cover) {
      // Small square cinnabar seal stamp beside top folio
      c.save();
      c.fillStyle = T.gold;
      c.beginPath(); c.roundRect(L, 66, 38, 38, 4); c.fill();
      c.font = font(fonts.serifOnly, 22, 700, false);
      c.fillStyle = '#ECF2EE'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('雅', L + 19, 85);
      c.restore();
    }
  }
  let y = titleBlock(c, type, heading, cover, { alignCenter, showDecor });

  const groups = copyGroups(copy, layout);
  if (mediaImage) {
    photoShowcaseLayout(c, type, fonts, mediaImage, groups, y, BOTTOM, {
      mediaImageB,
      photoStyle: page.photoStyle || 'showcase',
      photoCallout: page.photoCallout,
      photoLabels: page.photoLabels,
      brandMark,
      heading,
    });
  } else if (aiArtImage) {
    const availH = Math.max(420, BOTTOM - y);
    const hasBody = groups.length > 0;
    const artH = hasBody ? Math.round(availH * (cover ? 0.54 : 0.48)) : availH - 24;
    const artY = y + 8;
    drawSquircleArtTile(c, aiArtImage, L, artY, WIDTH, artH, 28);
    if (hasBody) {
      const boxY = artY + artH + 26;
      const boxH = Math.max(160, BOTTOM - boxY);
      glass(c, L, boxY, WIDTH, boxH, false);
      const listGroups = groups.slice(0, 3);
      const padX = 36;
      const items = flow(type, listGroups, WIDTH - padX * 2 - 64, 32, { labels: true, title: 35, gap: 1.42 });
      if (items) {
        const innerH = boxH - 36;
        const rowH = innerH / items.length;
        items.forEach((it, idx) => {
          const ry = boxY + 18 + idx * rowH;
          if (idx > 0) line(c, L + padX, ry, R - padX, ry, T.divider, 0.9);
          drawAppleIconBadge(c, listGroups[idx], L + padX, ry + Math.round((rowH - 44) / 2), 44, idx === 0);
          paintFlow(type, it, L + padX + 64, ry + Math.round((rowH - it.height) / 2), T.ivory);
        });
      } else {
        const boxMaxH = Math.max(80, boxH - 40);
        const bp = type.fitSafe(listGroups.join('\n\n'), { width: WIDTH - padX * 2, max: 30, min: 16, maxHeight: boxMaxH, style: 'body', gap: 1.44 });
        if (bp) type.paint(bp, L + padX, boxY + Math.round((boxH - bp.height) / 2), T.ivory, null, { x: L + padX - 2, y: boxY + 12, w: WIDTH - padX * 2 + 4, h: boxH - 24 });
      }
    }
  } else if (groups.length) {
    let bottom = BOTTOM;
    let ending = '';
    if (layout !== 'table' && layout !== 'stat' && groups.length > 2 && groups.at(-1).length <= 43 && TAKEAWAY.test(groups.at(-1))) {
      ending = groups.pop();
      bottom = 1282;
    }
    const [first, ...rest] = groups;
    const stepDeck = layout === 'steps' && rest.length >= 2 && rest.length <= 4 && !groupLabel(first, true)[0]
      && rest.every(text => groupLabel(text, true)[0]);
    const coverDeck = cover && rest.length >= 2 && /[。！？]$/u.test(first)
      && rest.slice(0, -1).every(text => /[、／/]$/u.test(text));
    if (layout !== 'table' && layout !== 'stat' && rest.length && first.length <= 44 && (KICKER.test(first) || stepDeck || coverDeck)) {
      const end = section(c, type, groups.shift(), y, 134, coverDeck ? 'deck' : 'intro');
      if (end === null) fail('text-overflow', '这一页的提示文字超出版面，请精简或拆页。');
      y = end + 28;
    }
    let fitted = false;
    const portraitChart = (layout === 'bar' || layout === 'trend') ? parseChartSeries(copy) : null;
    const portraitDonut = layout === 'donut' ? parseDonutSeries(copy) : null;
    const portraitQuote = layout === 'quote' ? parseQuoteCard(copy, heading) : null;
    if (cover) fitted = coverLayout(c, type, groups, y, bottom, { alignCenter, showDecor });
    else if (layout === 'bar' && portraitChart) { drawBarChartBox(c, type, fonts, portraitChart, L, y + 20, WIDTH, Math.min(760, bottom - y - 40)); fitted = true; }
    else if (layout === 'trend' && portraitChart && portraitChart.items.length >= 3) { drawTrendChartBox(c, type, fonts, portraitChart, L, y + 20, WIDTH, Math.min(720, bottom - y - 40)); fitted = true; }
    else if (layout === 'donut' && portraitDonut) { drawDonutChartLandscape(c, type, fonts, portraitDonut, L, y + 16, WIDTH, Math.min(820, bottom - y - 32)); fitted = true; }
    else if (layout === 'quote' && portraitQuote) { drawQuoteCardLandscape(c, type, fonts, portraitQuote, L, y + 28, WIDTH, Math.min(680, bottom - y - 56)); fitted = true; }
    else if (layout === 'table') fitted = tableLayout(c, type, copy, groups, y, bottom);
    else if (layout === 'stat') fitted = statHeroLayout(c, type, fonts, heading, groups, y, bottom, showDecor);
    else if (layout === 'steps' || layout === 'timeline' || layout === 'flow') fitted = timelineHorizontal(c, type, groups, y, bottom) || timelineVertical(c, type, groups, y, bottom);
    else if (layout === 'comparison') fitted = comparisonLayout(c, type, groups, y, bottom);
    else if (layout === 'cards' || layout === 'checklist') fitted = checklistLayout(c, type, groups, y, bottom);
    else if (layout === 'editorial') fitted = quoteLayout(c, type, groups, y, bottom);
    if (!fitted && !readingLayout(c, type, groups, y, bottom, showDecor, alignCenter)) {
      fail('text-overflow', '这一页的文字超出版面，请精简文字或增加一页；原文已保留。');
    }
    if (ending && section(c, type, ending, 1323, 132, 'ending') === null) {
      fail('text-overflow', '这一页的结论超出版面，请精简或拆页。');
    }
  }
  drawFooterBar(c, fonts, pageIndex, totalPages, brandMark, W, 1560, showDecor);

  if (ratio === '3:4') return canvas.encode('png');
  const dim = aspectDimensions(ratio);
  const out = createCanvas(dim.width, dim.height);
  const oc = out.getContext('2d');
  oc.fillStyle = linear(oc, 0, 0, dim.width, dim.height, T.bgStops);
  oc.fillRect(0, 0, dim.width, dim.height);
  const scale = Math.min(dim.width / W, dim.height / H);
  const dw = W * scale, dh = H * scale;
  oc.drawImage(canvas, (dim.width - dw) / 2, (dim.height - dh) / 2, dw, dh);
  return out.encode('png');
}

/**
 * Pixel-level thumbnail legibility, contrast & Xiaohongshu Discovery Feed pop audit.
 * Samples the real rendered cover PNG at mobile 2-column thumbnail scale (180px wide).
 */
export async function auditCoverVisualTelemetry(pngBuffer, { title = '', heading = '', copy = '', platform = 'xiaohongshu' } = {}) {
  const img = await loadImage(pngBuffer);
  const sw = 180;
  const sh = Math.max(80, Math.round(sw * (img.height / Math.max(1, img.width))));
  const sample = createCanvas(sw, sh);
  const sc = sample.getContext('2d');
  sc.drawImage(img, 0, 0, sw, sh);
  const { data } = sc.getImageData(0, 0, sw, sh);

  const lums = [];
  let satSum = 0, edgeDiffSum = 0, borderLumSum = 0, borderCount = 0;
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const idx = (y * sw + x) * 4;
      const r = data[idx], g = data[idx + 1], b = data[idx + 2];
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      lums.push(lum);
      const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
      satSum += maxC > 0 ? (maxC - minC) / maxC : 0;
      if (x === 0 || x === sw - 1 || y === 0 || y === sh - 1) {
        borderLumSum += lum;
        borderCount++;
      }
      if (x > 0 && y > 0) {
        const pIdx = (y * sw + (x - 1)) * 4;
        const pLum = 0.2126 * data[pIdx] + 0.7152 * data[pIdx + 1] + 0.0722 * data[pIdx + 2];
        edgeDiffSum += Math.abs(lum - pLum);
      }
    }
  }
  lums.sort((a, b) => a - b);
  const p5 = lums[Math.floor(lums.length * 0.05)] ?? 0;
  const p50 = lums[Math.floor(lums.length * 0.5)] ?? 128;
  const p95 = lums[Math.floor(lums.length * 0.95)] ?? 255;
  const spread = p95 - p5;
  const avgSat = satSum / Math.max(1, lums.length);
  const edgeEnergy = edgeDiffSum / Math.max(1, lums.length);
  const borderLum = borderLumSum / Math.max(1, borderCount);
  // Xiaohongshu feed canvas background is light ~#F5F5F5 (lum ≈ 245)
  const feedSeparation = Math.abs(borderLum - 245);

  const displayTitle = String(heading || title || '').replace(/==|\*\*/g, '').trim();
  const titleChars = Array.from(displayTitle).length;
  const copyChars = Array.from(String(copy || '').replace(/==|\*\*/g, '').trim()).length;
  const hasNumber = /\d/.test(displayTitle);
  const hasContrastHook = /别再|千万别|真相|差距|对比|避坑|反常识|为什么|原来|居然|只留|删掉|vs/i.test(displayTitle);
  const hasScene = /打工人|上班族|独居|租房|新手|普通人|每天|分钟|一周|周末|今年|202\d/i.test(displayTitle);

  const contrastScore = Math.max(25, Math.min(98, Math.round(32 + (spread / 255) * 62 + Math.min(12, edgeEnergy * 0.6))));
  const feedPopScore = Math.max(30, Math.min(98, Math.round(
    45 + Math.min(34, (feedSeparation / 180) * 34) + Math.min(18, avgSat * 46) + (borderLum < 80 ? 8 : 0),
  )));
  let legibilityScore = 88;
  if (titleChars === 0) legibilityScore -= 40;
  else if (platform === 'xiaohongshu' && titleChars > 22) legibilityScore -= Math.min(28, (titleChars - 22) * 3);
  else if (titleChars < 6) legibilityScore -= 12;
  if (copyChars > 90 && platform === 'xiaohongshu') legibilityScore -= Math.min(18, Math.round((copyChars - 90) * 0.25));
  if (spread < 95) legibilityScore -= 16;
  legibilityScore = Math.max(25, Math.min(98, legibilityScore));

  let hookScore = 54 + (hasNumber ? 16 : 0) + (hasContrastHook ? 16 : 0) + (hasScene ? 10 : 0);
  if (titleChars >= 9 && titleChars <= 20) hookScore += 6;
  if (/干货分享|实用技巧|经验分享|随手记录/.test(displayTitle)) hookScore -= 22;
  hookScore = Math.max(20, Math.min(98, hookScore));

  const overallScore = Math.round(contrastScore * 0.25 + feedPopScore * 0.25 + legibilityScore * 0.25 + hookScore * 0.25);
  const verdict = overallScore >= 78 ? 'strong' : overallScore >= 60 ? 'improve' : 'remake';

  const strengths = [];
  const warnings = [];
  if (spread >= 145) strengths.push('明暗动态范围充足，缩略图主次层级清晰');
  else warnings.push('画面明暗反差偏平，在手机小图里主视觉容易模糊，建议换用更高对比度主题');
  if (feedSeparation >= 45 || avgSat >= 0.16) strengths.push('封面边界与小红书浅灰信息流区分明显，不易融进背景');
  else warnings.push('封面边缘偏浅灰白，在双列浅色信息流中辨识度偏弱，建议切换深色系或暖彩纸主题');
  if (titleChars >= 8 && titleChars <= 20) strengths.push(`首图标题 ${titleChars} 字，双列信息流 2 行内可完整读完`);
  else if (titleChars > 22) warnings.push(`首图标题 ${titleChars} 字偏长，双列卡片容易截断，建议压缩到 12–18 字`);
  else if (titleChars < 7) warnings.push('首图标题偏短，信息钩子不足，建议补具体数字或场景人群');
  if (hasNumber || hasContrastHook) strengths.push('标题具备数字或反差锚点，能制造停留欲');
  else warnings.push('标题缺少数字锚点或反差词（如「3步 / 只留 / 避坑 / 为什么」），点击冲动偏弱');
  if (copyChars > 85 && platform === 'xiaohongshu') warnings.push(`首图副文案 ${copyChars} 字偏密，缩略图易显拥挤，建议精简到 25–45 字`);

  return {
    overallScore,
    verdict,
    dimensions: {
      contrast: contrastScore,
      feedPop: feedPopScore,
      legibility: legibilityScore,
      hook: hookScore,
    },
    strengths,
    warnings,
    stats: {
      width: img.width,
      height: img.height,
      luminanceSpread: Math.round(spread),
      medianLuminance: Math.round(p50),
      borderLuminance: Math.round(borderLum),
      saturationPct: Math.round(avgSat * 100),
      titleChars,
      copyChars,
    },
  };
}

/**
 * Renders a realistic 1080x1440 Xiaohongshu 2-column Discovery Feed simulation PNG
 * placing the user's actual cover at top-left against 3 high-contrast neighboring cards.
 */
export async function renderFeedSimulationPng(coverPngBuffer, { title = '', author = '我', likes = 328, pageCount = 4 } = {}) {
  const fonts = selectFonts(THEMES['obsidian-gold']);
  const fw = 1080, fh = 1440;
  const canvas = createCanvas(fw, fh);
  const c = canvas.getContext('2d');

  // Light mobile feed backdrop
  c.fillStyle = '#F5F6F8';
  c.fillRect(0, 0, fw, fh);

  // Mobile status bar & Xiaohongshu top tabs
  c.fillStyle = '#FFFFFF';
  c.fillRect(0, 0, fw, 146);
  c.font = font(fonts.number, 26, 700, false);
  c.fillStyle = '#111827';
  c.textBaseline = 'middle';
  c.fillText('09:41', 42, 42);
  c.textAlign = 'right';
  c.fillText('5G  100%', fw - 42, 42);
  c.textAlign = 'center';
  c.font = font(fonts.song, 30, 500, false);
  c.fillStyle = '#94A3B8';
  c.fillText('关注', fw / 2 - 140, 104);
  c.font = font(fonts.song, 34, 700, false);
  c.fillStyle = '#111827';
  c.fillText('发现', fw / 2, 102);
  c.fillStyle = '#FF2442';
  c.beginPath();
  c.roundRect(fw / 2 - 28, 128, 56, 6, 3);
  c.fill();
  c.font = font(fonts.song, 30, 500, false);
  c.fillStyle = '#94A3B8';
  c.fillText('附近', fw / 2 + 140, 104);
  c.textAlign = 'left';

  const pad = 22, gap = 20;
  const colW = Math.floor((fw - pad * 2 - gap) / 2);
  const coverH = Math.round(colW * (4 / 3));
  const cardTextH = 148;

  const drawFeedCardShell = (x, y, cardH, cardTitle, cardAuthor, cardLikes, isMine, drawVisual) => {
    c.save();
    c.shadowColor = 'rgba(15,23,42,0.08)';
    c.shadowBlur = 18;
    c.shadowOffsetY = 6;
    c.fillStyle = '#FFFFFF';
    c.beginPath();
    c.roundRect(x, y, colW, cardH, 20);
    c.fill();
    c.restore();

    const imgH = cardH - cardTextH;
    c.save();
    c.beginPath();
    c.roundRect(x, y, colW, imgH, [20, 20, 0, 0]);
    c.clip();
    drawVisual(x, y, colW, imgH);
    c.restore();

    if (isMine) {
      c.save();
      c.strokeStyle = '#FF2442';
      c.lineWidth = 4;
      c.beginPath();
      c.roundRect(x + 2, y + 2, colW - 4, cardH - 4, 20);
      c.stroke();
      c.fillStyle = '#FF2442';
      c.beginPath();
      c.roundRect(x + 14, y + 14, 134, 38, 19);
      c.fill();
      c.font = font(fonts.song, 21, 700, false);
      c.fillStyle = '#FFFFFF';
      c.textBaseline = 'middle';
      c.fillText('● 你的首图', x + 28, y + 33);
      if (pageCount > 1) {
        c.fillStyle = 'rgba(15,23,42,0.68)';
        c.beginPath();
        c.roundRect(x + colW - 86, y + 14, 72, 34, 17);
        c.fill();
        c.font = font(fonts.number, 20, 600, false);
        c.fillStyle = '#FFFFFF';
        c.textAlign = 'center';
        c.fillText(`1/${pageCount}`, x + colW - 50, y + 31);
        c.textAlign = 'left';
      }
      c.restore();
    }

    // 2-line truncated title
    const clean = String(cardTitle || '未命名笔记').replace(/==|\*\*/g, '').trim();
    c.font = font(fonts.song, 26, 600, false);
    c.fillStyle = '#1E293B';
    c.textBaseline = 'top';
    const maxW = colW - 32;
    let line1 = '', line2 = '';
    for (const ch of clean) {
      if (!line2 && c.measureText(line1 + ch).width <= maxW) line1 += ch;
      else if (c.measureText(line2 + ch).width <= maxW - 22) line2 += ch;
      else { line2 += '…'; break; }
    }
    c.fillText(line1, x + 16, y + imgH + 16);
    if (line2) c.fillText(line2, x + 16, y + imgH + 52);

    // Author + heart bar
    const footY = y + cardH - 36;
    c.fillStyle = isMine ? '#FF2442' : '#CBD5E1';
    c.beginPath();
    c.arc(x + 30, footY, 13, 0, Math.PI * 2);
    c.fill();
    c.font = font(fonts.song, 19, 500, false);
    c.fillStyle = '#64748B';
    c.textBaseline = 'middle';
    c.fillText(String(cardAuthor || '作者').slice(0, 10), x + 50, footY);
    c.textAlign = 'right';
    c.fillText(`♡ ${cardLikes}`, x + colW - 18, footY);
    c.textAlign = 'left';
  };

  const userImg = await loadImage(coverPngBuffer);
  const topY = 166;
  // Slot 1: User's real cover (top-left, primary eye-fixation spot)
  drawFeedCardShell(pad, topY, coverH + cardTextH, title, author, likes, true, (x, y, w, h) => {
    const ratio = userImg.width / Math.max(1, userImg.height);
    const boxRatio = w / Math.max(1, h);
    let dw, dh, dx, dy;
    if (ratio > boxRatio) { dh = h; dw = h * ratio; dx = x - (dw - w) / 2; dy = y; }
    else { dw = w; dh = w / ratio; dx = x; dy = y - (dh - h) / 2; }
    c.drawImage(userImg, dx, dy, dw, dh);
  });

  // Slot 2: High-contrast warm lifestyle rival card (top-right)
  const r2H = Math.round(coverH * 0.86) + cardTextH;
  drawFeedCardShell(pad + colW + gap, topY, r2H, '租房 300 块爆改极简书桌｜朋友来问爆链接', '森系收纳志', '2.4k', false, (x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, '#F5E6D3'); g.addColorStop(1, '#E2C5A4');
    c.fillStyle = g; c.fillRect(x, y, w, h);
    c.fillStyle = '#FFFFFFCC'; c.beginPath(); c.roundRect(x + 28, y + h * 0.18, w - 56, h * 0.62, 18); c.fill();
    c.fillStyle = '#9A3412'; c.font = font(fonts.song, 42, 700, false); c.textBaseline = 'top';
    c.fillText('300元', x + 52, y + h * 0.28);
    c.fillStyle = '#292524'; c.font = font(fonts.song, 30, 700, false);
    c.fillText('出租屋书桌改造', x + 52, y + h * 0.44);
    c.fillStyle = '#78716C'; c.font = font(fonts.song, 22, 500, false);
    c.fillText('附清单 · 零打孔实拍', x + 52, y + h * 0.58);
  });

  // Slot 3: Dark high-impact data rival card (bottom-right)
  const r3Y = topY + r2H + gap;
  drawFeedCardShell(pad + colW + gap, r3Y, Math.min(fh - r3Y - 24, coverH + cardTextH), '别再死磕长提示词了，这 4 个开关效率翻倍', 'AI工具研习社', '4.1k', false, (x, y, w, h) => {
    const g = c.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, '#0F172A'); g.addColorStop(1, '#1E293B');
    c.fillStyle = g; c.fillRect(x, y, w, h);
    c.fillStyle = '#38BDF8'; c.fillRect(x + 32, y + 48, 64, 6);
    c.fillStyle = '#F8FAFC'; c.font = font(fonts.song, 38, 700, false); c.textBaseline = 'top';
    c.fillText('效率翻倍的', x + 32, y + 76);
    c.fillStyle = '#FACC15'; c.fillText('4 个隐藏开关', x + 32, y + 132);
  });

  // Slot 4: Editorial minimal rival card (bottom-left)
  const r4Y = topY + coverH + cardTextH + gap;
  if (fh - r4Y > 220) {
    drawFeedCardShell(pad, r4Y, fh - r4Y - 20, '普通人读完这 5 本书，表达力直接甩开同龄人', '书单主理人', '1.8k', false, (x, y, w, h) => {
      c.fillStyle = '#EAE4D8'; c.fillRect(x, y, w, h);
      c.fillStyle = '#1F2937'; c.font = font(fonts.song, 34, 700, false); c.textBaseline = 'top';
      c.fillText('高密度好书清单', x + 32, y + 44);
    });
  }

  return canvas.encode('png');
}
