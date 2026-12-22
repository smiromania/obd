import { Link } from 'react-router-dom'
import { useL } from '../app/store'
export function NeedCar({ what }: { what: string }) {
  const L = useL()
  return <div className="empty"><p>{what}</p><Link className="button primary" to="/">{L('Conectează mașina', 'Connect your car')}</Link></div>
}
