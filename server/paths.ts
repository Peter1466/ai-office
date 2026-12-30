// @ts-nocheck
// Paths are kept with forward slashes, the way commands spell them, so Windows ones compare like any other.
import os from 'node:os'
import path from 'node:path'

// Git Bash writes C:\work as /c/work
export const readWindowsPath = file => file.replace(/\\/g, '/').replace(/^\/([a-z])(?=\/)/i, '$1:').replace(/^[a-z]:/, drive => drive.toUpperCase())
export const tidy = file => process.platform === 'win32' && typeof file === 'string' ? readWindowsPath(file) : file
export const isAbsolute = file => /^([a-z]:)?\//i.test(file)
export const resolve = (from, to) => path.posix.normalize(isAbsolute(to) ? to : `${from}/${to}`).replace(/(.)\/$/, '$1')
export const HOME = tidy(os.homedir())
export const TEMP = tidy(os.tmpdir())
export const PASEO = process.env.PASEO_HOME || path.join(os.homedir(), '.paseo')
// Whole paths, as a chat in another folder is told them too
export const CACHE = path.resolve(process.env.AGENT_OFFICE_CACHE || path.join(os.homedir(), '.cache', 'agent-office', 'pulls.json'))
export const REVIEWS = path.join(path.dirname(CACHE), 'reviews')
export const { basename, dirname, join, relative } = path.posix
