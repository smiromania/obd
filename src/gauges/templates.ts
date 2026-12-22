import type { Dashboard, Kind, Widget, WidgetOpts } from './types'

type W = [Kind, string | string[], x: number, y: number, w: number, h: number, WidgetOpts?]
export interface Template {
  id: string
  name: { ro: string; en: string }
  about: { ro: string; en: string }
  tag: 'drive' | 'sport' | 'economy' | 'workshop' | 'electric'
  skin: string
  widgets: W[]
}
const T = (id: string, tag: Template['tag'], skin: string, ro: string, en: string, aboutRo: string, aboutEn: string, widgets: W[]): Template => ({
  id, tag, skin, name: { ro, en }, about: { ro: aboutRo, en: aboutEn }, widgets,
})

export const TEMPLATES: Template[] = [
  T('zi-de-zi', 'drive', 'petrol', 'Zi de zi', 'Everyday', 'Viteză, turație și ce se strică primul: antigel și baterie.', 'Speed, revs and what fails first: coolant and battery.', [
    ['dial', 'speed', 0, 0, 5, 8], ['dial', 'rpm', 7, 0, 5, 8], ['arc', 'coolant', 5, 0, 2, 3], ['arc', 'fuelLevel', 5, 3, 2, 3], ['digital', 'battery', 5, 6, 2, 2],
    ['bar', 'consumption', 0, 8, 4, 2], ['bar', 'load', 4, 8, 4, 2], ['digital', 'tripDistance', 8, 8, 2, 2], ['digital', 'tripAverage', 10, 8, 2, 2],
  ]),
  T('sport', 'sport', 'clasic', 'Sport', 'Sport', 'Turația în centru, cu bandă de schimbare a treptei.', 'Revs in the middle, with a shift strip on top.', [
    ['strip', 'rpm', 0, 0, 12, 2], ['dial', 'rpm', 3, 2, 6, 8], ['digital', 'speed', 0, 2, 3, 3], ['arc', 'boost', 0, 5, 3, 5], ['arc', 'power', 9, 2, 3, 4], ['bar', 'throttle', 9, 6, 3, 2], ['bar', 'coolant', 9, 8, 3, 2],
  ]),
  T('motorina', 'workshop', 'petrol', 'Diesel turbo', 'Turbo diesel', 'Rampă, turbină, EGR și filtru de particule.', 'Rail, turbo, EGR and particulate filter.', [
    ['dial', 'boost', 0, 0, 4, 6], ['dial', 'rail', 4, 0, 4, 6], ['dial', 'egt1', 8, 0, 4, 6], ['bar', 'dpfDelta', 0, 6, 4, 2], ['bar', 'egrCmd', 4, 6, 4, 2], ['bar', 'maf', 8, 6, 4, 2], ['graph', 'boost', 0, 8, 6, 3], ['graph', 'rail', 6, 8, 6, 3],
  ]),
  T('economie', 'economy', 'alb', 'Economie', 'Economy', 'Consum acum, consum mediu și costul drumului.', 'Consumption now, on average, and what the trip costs.', [
    ['half', 'consumption', 0, 0, 6, 6, { max: 20 }], ['digital', 'tripAverage', 6, 0, 3, 3], ['digital', 'tripCost', 9, 0, 3, 3], ['digital', 'tripDistance', 6, 3, 3, 3], ['digital', 'tripFuel', 9, 3, 3, 3], ['graph', 'consumption', 0, 6, 8, 4, { max: 20 }], ['bar', 'throttle', 8, 6, 4, 2], ['bar', 'fuelLevel', 8, 8, 4, 2],
  ]),
  T('autostrada', 'drive', 'albastru', 'Autostradă', 'Motorway', 'Puține elemente, cifre mari, bune de citit de la distanță.', 'Few items, large digits, easy to read at a distance.', [
    ['digital', 'speed', 0, 0, 7, 6], ['half', 'rpm', 7, 0, 5, 4], ['digital', 'consumption', 7, 4, 5, 2], ['bar', 'coolant', 0, 6, 4, 2], ['bar', 'fuelLevel', 4, 6, 4, 2], ['digital', 'tripTime', 8, 6, 4, 2],
  ]),
  T('circuit', 'sport', 'circuit', 'Zi de circuit', 'Track day', 'Cronometru, forță G și temperaturile care contează.', 'Timer, G-force and the temperatures that matter.', [
    ['dial', 'rpm', 0, 0, 6, 9], ['digital', 'speed', 6, 0, 3, 3], ['gforce', 'accelG', 9, 0, 3, 5], ['sprint', 'speed', 6, 3, 3, 4, { from: 0, to: 100 }], ['bar', 'oilTemp', 6, 7, 3, 2], ['bar', 'coolant', 9, 7, 3, 2], ['digital', 'iat', 9, 5, 3, 2],
  ]),
  T('acceleratie', 'sport', 'clasic', 'Cronometre', 'Sprints', 'De la 0 la 100, de la 80 la 120, plus putere și cuplu.', '0 to 100, 80 to 120, plus power and torque.', [
    ['sprint', 'speed', 0, 0, 4, 4, { from: 0, to: 100 }], ['sprint', 'speed', 4, 0, 4, 4, { from: 80, to: 120 }], ['sprint', 'speed', 8, 0, 4, 4, { from: 0, to: 50 }], ['stats', 'power', 0, 4, 3, 3], ['stats', 'torque', 3, 4, 3, 3], ['graph', 'speed', 6, 4, 6, 3], ['strip', 'rpm', 0, 7, 12, 2],
  ]),
  T('incalzire', 'drive', 'chihlimbar', 'Pornire la rece', 'Cold start', 'Așteaptă uleiul și antigelul înainte să accelerezi.', 'Wait for oil and coolant before you push.', [
    ['twin', ['coolant', 'oilTemp'], 0, 0, 5, 7], ['digital', 'ambient', 5, 0, 3, 2], ['digital', 'iat', 5, 2, 3, 2], ['digital', 'battery', 5, 4, 3, 3], ['half', 'rpm', 8, 0, 4, 4], ['bar', 'lambdaCmd', 8, 4, 4, 3], ['graph', 'coolant', 0, 7, 12, 3],
  ]),
  T('digital-85', 'drive', 'lcd', 'Bord digital 1985', '1985 digital dash', 'Segmente luminoase, ca pe bordurile anilor optzeci.', 'Lit segments, like the dashboards of the eighties.', [
    ['strip', 'rpm', 0, 0, 12, 3], ['digital', 'speed', 0, 3, 6, 5], ['column', 'coolant', 6, 3, 1, 5], ['column', 'fuelLevel', 7, 3, 1, 5], ['column', 'battery', 8, 3, 1, 5], ['column', 'load', 9, 3, 1, 5], ['digital', 'consumption', 10, 3, 2, 3], ['clock', [], 10, 6, 2, 2],
  ]),
  T('clasic-62', 'drive', 'retro', 'Epocă', 'Vintage', 'Trei cadrane crem, fără nimic în plus.', 'Three cream dials and nothing else.', [
    ['dial', 'speed', 3, 0, 6, 9], ['dial', 'coolant', 0, 2, 3, 5], ['dial', 'fuelLevel', 9, 2, 3, 5],
  ]),
  T('noapte', 'drive', 'noapte', 'Noapte', 'Night', 'Roșu pe negru, ca să nu te orbească ecranul.', 'Red on black, so the screen does not dazzle.', [
    ['digital', 'speed', 0, 0, 6, 5], ['half', 'rpm', 6, 0, 6, 5], ['bar', 'coolant', 0, 5, 5, 2], ['bar', 'fuelLevel', 5, 5, 5, 2], ['lamp', 'battery', 10, 5, 1, 2], ['lamp', 'oilTemp', 11, 5, 1, 2],
  ]),
  T('proiectie', 'drive', 'noapte', 'Proiecție pe parbriz', 'Windscreen projection', 'Foarte puțin, foarte mare. Pornește modul oglindă și pune telefonul pe bord.', 'Very little, very large. Turn on mirror mode and lay the phone on the dash.', [
    ['digital', 'speed', 0, 0, 8, 6], ['digital', 'rpm', 8, 0, 4, 3], ['digital', 'consumption', 8, 3, 4, 3], ['strip', 'rpm', 0, 6, 12, 2],
  ]),
  T('amestec', 'workshop', 'alb', 'Amestec și corecții', 'Fuel trims', 'Caută aer fals, injectoare și debitmetru obosit.', 'Find vacuum leaks, tired injectors and air meters.', [
    ['half', 'stft1', 0, 0, 4, 4], ['half', 'ltft1', 4, 0, 4, 4], ['half', 'trimTotal1', 8, 0, 4, 4], ['graph', 'stft1', 0, 4, 6, 3], ['graph', 'ltft1', 6, 4, 6, 3], ['bar', 'maf', 0, 7, 3, 2], ['bar', 'map', 3, 7, 3, 2], ['bar', 'load', 6, 7, 3, 2], ['bar', 'rpm', 9, 7, 3, 2],
  ]),
  T('lambda', 'workshop', 'petrol', 'Sonde lambda și catalizator', 'Oxygen sensors and catalyst', 'Sonda din spate trebuie să stea calmă dacă trăiește catalizatorul.', 'The rear sensor stays calm when the catalyst is healthy.', [
    ['graph', 'o2b1s1', 0, 0, 8, 4], ['graph', 'o2b1s2', 0, 4, 8, 4], ['dial', 'cat11', 8, 0, 4, 5], ['digital', 'afr', 8, 5, 2, 3], ['digital', 'lambda11', 10, 5, 2, 3], ['bar', 'coolant', 0, 8, 6, 2], ['bar', 'rpm', 6, 8, 6, 2],
  ]),
  T('gpl', 'economy', 'petrol', 'GPL', 'LPG', 'Compară corecțiile pe gaz cu cele pe benzină.', 'Compare trims on gas with those on petrol.', [
    ['dial', 'ltft1', 0, 0, 4, 6], ['dial', 'stft1', 4, 0, 4, 6], ['stats', 'ltft1', 8, 0, 4, 3], ['digital', 'tripCost', 8, 3, 4, 3], ['graph', 'trimTotal1', 0, 6, 8, 3], ['bar', 'coolant', 8, 6, 4, 3],
  ]),
  T('baterie', 'workshop', 'soare', 'Baterie și alternator', 'Battery and alternator', 'Sub 12,4 V cu motorul oprit sau sub 13,5 V pornit înseamnă control.', 'Under 12.4 V parked or 13.5 V running deserves a check.', [
    ['dial', 'battery', 0, 0, 5, 8], ['stats', 'battery', 5, 0, 4, 4], ['digital', 'ecuVoltage', 9, 0, 3, 4], ['graph', 'battery', 5, 4, 7, 4, { min: 10, max: 16 }],
  ]),
  T('temperaturi', 'workshop', 'chihlimbar', 'Temperaturi', 'Temperatures', 'Toate temperaturile într-un loc, pentru remorcă sau munte.', 'Every temperature in one place, for towing or mountains.', [
    ['dial', 'coolant', 0, 0, 4, 6], ['dial', 'oilTemp', 4, 0, 4, 6], ['dial', 'm:transmissionFluidTemperature', 8, 0, 4, 6], ['bar', 'iat', 0, 6, 3, 2], ['bar', 'ambient', 3, 6, 3, 2], ['bar', 'egt1', 6, 6, 3, 2], ['bar', 'cat11', 9, 6, 3, 2], ['graph', 'coolant', 0, 8, 12, 3],
  ]),
  T('electric', 'electric', 'petrol', 'Mașină electrică', 'Electric car', 'Bateria de tracțiune, din profilul mașinii.', 'The traction battery, read through the car profile.', [
    ['dial', 'speed', 0, 0, 5, 8], ['arc', 'm:stateOfCharge', 5, 0, 4, 5], ['digital', 'hybridBattery', 9, 0, 3, 3], ['digital', 'm:tractionBatteryVoltage', 9, 3, 3, 2], ['half', 'm:tractionBatteryCurrent', 5, 5, 4, 3], ['digital', 'm:electricRange', 9, 5, 3, 3], ['graph', 'speed', 0, 8, 8, 3], ['bar', 'battery', 8, 8, 4, 3],
  ]),
  T('hibrid', 'electric', 'albastru', 'Hibrid', 'Hybrid', 'Urmărește când pornește motorul și cât are bateria.', 'See when the engine starts and how full the battery is.', [
    ['dial', 'rpm', 0, 0, 4, 6], ['arc', 'hybridBattery', 4, 0, 4, 6], ['dial', 'speed', 8, 0, 4, 6], ['digital', 'consumption', 0, 6, 3, 3], ['digital', 'tripAverage', 3, 6, 3, 3], ['graph', 'rpm', 6, 6, 6, 3],
  ]),
  T('anvelope', 'drive', 'petrol', 'Anvelope', 'Tires', 'Presiuni reale, dacă mașina le raportează prin profil.', 'Real pressures, when the car reports them through its profile.', [
    ['tires', ['m:frontLeftTirePressure', 'm:frontRightTirePressure', 'm:rearLeftTirePressure', 'm:rearRightTirePressure'], 0, 0, 6, 8], ['digital', 'speed', 6, 0, 6, 4], ['digital', 'ambient', 6, 4, 3, 4], ['digital', 'tripDistance', 9, 4, 3, 4],
  ]),
  T('atelier', 'workshop', 'soare', 'Masa de lucru', 'Workbench', 'Multe valori deodată, pentru diagnoză pe loc.', 'Many values at once, for diagnosis in the workshop.', [
    ['list', ['rpm', 'load', 'throttle', 'timing', 'map', 'maf', 'iat', 'coolant'], 0, 0, 4, 8], ['list', ['stft1', 'ltft1', 'lambdaCmd', 'lambda11', 'o2b1s1', 'o2b1s2', 'rail', 'egrCmd'], 4, 0, 4, 8], ['graph', 'rpm', 8, 0, 4, 3], ['graph', 'load', 8, 3, 4, 3], ['digital', 'battery', 8, 6, 4, 2],
  ]),
]

const uid = () => crypto.randomUUID().slice(0, 8)
export function toWidgets(t: Template): Widget[] {
  return t.widgets.map(([kind, s, x, y, w, h, opts]) => ({ id: uid(), kind, signals: Array.isArray(s) ? s : [s], x, y, w, h, opts: opts ?? {} }))
}
/** A dashboard still carrying its template's name follows the chosen language. */
export function boardName(d: Dashboard, lang: 'ro' | 'en') {
  const t = TEMPLATES.find((x) => x.id === d.template)
  return t && (d.name === t.name.ro || d.name === t.name.en) ? t.name[lang] : d.name
}
export function fromTemplate(t: Template, lang: 'ro' | 'en' = 'en'): Dashboard {
  return { id: uid(), name: t.name[lang], skin: t.skin, custom: {}, widgets: toWidgets(t), template: t.id }
}
