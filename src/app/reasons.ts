import type { Reason } from '../core/guard'
import { GuardError } from '../core/guard'
import { ElmError } from '../core/elm'
import { NegativeResponse, NRC } from '../core/session'

type L = (ro: string, en: string) => string

export function reasonText(r: Reason, L: L): string {
  switch (r) {
    case 'ok': return ''
    case 'needs-service': return L('Nivelul de siguranță e pe doar citire. Schimbă-l în Setări.', 'The safety level is read-only. Change it in Settings.')
    case 'needs-expert': return L('Comanda cere nivelul Expert, din Setări.', 'This command needs the Expert level, in Settings.')
    case 'needs-confirm': return L('Comanda trebuie confirmată întâi.', 'This command must be confirmed first.')
    case 'moving': return L('Mașina se mișcă. Oprește complet.', 'The car is moving. Come to a full stop.')
    case 'engine-on': return L('Motorul merge. Oprește-l și lasă contactul pus.', 'The engine is running. Stop it and leave the ignition on.')
    case 'state-unknown': return L('Nu pot confirma că mașina stă cu motorul oprit, deci nu trimit comanda.', 'I cannot confirm the car is parked with the engine off, so the command is not sent.')
    case 'low-voltage': return L('Bateria e sub 12 V. Pune un redresor înainte de scriere.', 'The battery is under 12 V. Attach a charger before writing.')
    case 'voltage-unknown': return L('Adaptorul nu măsoară tensiunea, iar fără ea scrierea e riscantă.', 'The adapter does not measure voltage, and writing without it is risky.')
    case 'programming': return L('Programarea și scrierea memoriei sunt blocate definitiv: pot strica un modul.', 'Programming and memory access are always blocked: they can ruin a module.')
    case 'security': return L('Accesul securizat este blocat definitiv.', 'Security access is always blocked.')
    case 'vin': return L('Seria de șasiu nu poate fi schimbată din aplicație.', 'The VIN cannot be changed from this app.')
    case 'comms': return L('Oprirea comunicației între module este blocată definitiv.', 'Disabling communication between modules is always blocked.')
    case 'unknown-service': return L('Serviciu necunoscut, deci blocat.', 'Unknown service, so it is blocked.')
    case 'adapter-config': return L('Comanda ar schimba permanent adaptorul, deci e blocată.', 'The command would change the adapter permanently, so it is blocked.')
    case 'malformed': return L('Comanda nu e scrisă corect. Folosește perechi hexazecimale.', 'The command is not well formed. Use hexadecimal pairs.')
  }
}

export function errorText(e: unknown, L: L): string {
  if (e instanceof GuardError) return reasonText(e.verdict.reason, L)
  if (e instanceof NegativeResponse) return L('Modulul a refuzat: ', 'The module refused: ') + (NRC[e.nrc] ? L(NRC[e.nrc].ro, NRC[e.nrc].en) : e.message)
  if (e instanceof ElmError)
    return {
      timeout: L('Fără răspuns la timp.', 'No answer in time.'), closed: L('Legătura e închisă.', 'The link is closed.'), 'no-data': L('Mașina nu a răspuns la cerere.', 'The car did not answer this request.'),
      bus: L('Eroare pe magistrala mașinii.', 'Error on the car’s bus.'), unsupported: L('Adaptorul sau protocolul nu permite asta.', 'The adapter or protocol does not allow this.'),
      'no-vehicle': L('Mașina nu răspunde.', 'The car does not answer.'), 'no-adapter': L('Adaptorul nu răspunde.', 'The adapter does not answer.'), overflow: L('Prea multe date pentru adaptor.', 'Too much data for the adapter.'),
    }[e.code]
  return (e as Error)?.message ?? String(e)
}
