import { office } from '../../game/demo.mjs'
import { send, run, post, clicking, sent, text } from '../bench/browser.mjs'
import { isOn, answered, openOffice } from '../bench/panel.mjs'

// Alerts outside the office
export default async function checkAlerts(check) {
  const click = clicking(10)
  await openOffice()
  const alerts = (isOn, canChange = true) => ({ ...office(12), choices: { canChange, on: { notify: isOn } } })
  const isChecked = () => run(`document.querySelector('#alerts').getAttribute('aria-checked')`)
  await post(alerts(false)); await run('__step(10)'); await sent()
  check('the alerts switch is off and labelled', await isChecked() === 'false' && await text('#alerts') === 'Alerts' && await run(`document.querySelector('#alerts').getAttribute('role') === 'switch' && !document.querySelector('#why').textContent`))
  await run(`document.querySelector('#alerts').focus()`); const space = async () => { await send('Input.dispatchKeyEvent', { type: 'keyDown', key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' }); await send('Input.dispatchKeyEvent', { type: 'keyUp', key: ' ', code: 'Space', windowsVirtualKeyCode: 32 }); await run('__step(3)') }
  await space(); await space()
  check('the keyboard turns it on, once, and keeps the focus', (await sent()) === '{"choose":{"name":"notify","isOn":true}}' && await run(`document.activeElement.id`) === 'alerts')
  await answered('choice:notify', 'sent'); await post(alerts(true)); await run('__step(5)')
  check('it shows what the reading says', await isChecked() === 'true')
  await sent(); await click('#alerts'); check('and can be turned off again', (await sent()) === '{"choose":{"name":"notify","isOn":false}}')
  await answered('choice:notify', 'failed'); check('a failed change says so', await text('#why') === 'Could not send. Try again')
  await sent(); await click('#alerts'); check('and can be tried again', (await sent()) === '{"choose":{"name":"notify","isOn":false}}')
  await answered('choice:notify', 'refused'); check('a refused change says so', await text('#why') === 'Could not change the settings file')
  await sent(); await click('#alerts'); check('and it can be asked again too', (await sent()) === '{"choose":{"name":"notify","isOn":false}}')
  await post(alerts(false, false)); await run('__step(5)'); await click('#alerts')
  check('it is off limits with a reason when the settings cannot be written', (await sent()) === '' && !(await isOn('#alerts')) && (await text('#why')).startsWith("Alerts can't be changed"))
}
