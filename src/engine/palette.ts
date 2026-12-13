import {rgb,clamp} from './utils.js';
export function paletteColor(colors:string[],position:number):number[]{const t=clamp(position,0,1)*(colors.length-1),i=Math.min(colors.length-2,Math.floor(t)),a=rgb(colors[i]),b=rgb(colors[i+1]);return a.map((v,k)=>v+(b[k]-v)*(t-i));}
