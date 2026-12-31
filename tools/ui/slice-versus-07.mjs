// Optional art import, separate from the offline game build. All coordinates
// below are in the producer-approved 1672 x 941 desktop design (07).
import {execFileSync} from 'node:child_process'
import {mkdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))
const source = resolve(process.argv[2] ?? resolve(root, 'outputs/酒馆整备页设计/07-对战信息/01-对战信息.png'))
const dest = resolve(root, 'assets/ui/versus/07')
mkdirSync(dest, {recursive:true})
function sprite(name, ...ops) {
  execFileSync('magick', [source,...ops.flat(),'-strip','-define','webp:lossless=true',resolve(dest, name+'.webp')])
}
function box(x,y,w,h) {
  return ['-crop',w+'x'+h+'+'+x+'+'+y,'+repage']
}
// The middle of each strip consists entirely of undecorated material.
// Typesetting, state and badges are supplied by the controls at runtime.
function strip(name, y, h, columns) {
  sprite(name, ...columns.map(([x,w])=>['(','-clone','0',...box(x,y,w,h),')']),'-delete','0','+append')
}
function frame(name,x,y,w,h) {
  const a=16,b=w-a-1,d=h-18,r=16
  const cut=[[a,a+r],[a+r,a],[b-r,a],[b,a+r],[b,d-r],[b-r,d],[a+r,d],[a,d-r]]
  sprite(name,box(x,y,w,h),
    '(', '-size',w+'x'+h,'xc:white','-fill','black','-draw','polygon '+cut.join(' '),'-alpha','off',')',
    '-compose','CopyOpacity','-composite')
}

frame('chart',677,130,455,647)
frame('ledger',1143,130,508,676)
sprite('oak',box(690,0,400,60))
sprite('leather',box(1330,625,161,47))
sprite('compass',box(713,145,63,61))
sprite('stylus',box(1099,299,23,226))
sprite('gear',box(1183,156,43,42))
sprite('book-tab',box(337,0,162,84),
  '(', '+clone', ...box(13,3,22,41), '-resize','106x41!',')','-geometry','+28+3','-composite')
strip('ally',337,65,[[1164,84],[1335,165],[1622,12]])
strip('enemy',477,66,[[1164,84],[1335,165],[1622,12]])
strip('switch-map',682,61,[[712,86],[1013,90]])
strip('key',282,40,[[1175,16],[1304,13]])
strip('seat',401,62,[[1170,14],[1478,96],[1613,14]])
// Use only the metal circumference, never the original emblem or scenery.
sprite('rim',box(156,792,78,78),
  '(', '-size','78x78','xc:black','-fill','white','-draw','circle 38.5,38.5 76,38.5',
  '-fill','black','-draw','circle 38.5,38.5 69.5,38.5','-alpha','off',')','-compose','CopyOpacity','-composite')
