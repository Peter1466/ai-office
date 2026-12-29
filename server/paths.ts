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
export const { basename, dirname, join, relative } = path.posix
