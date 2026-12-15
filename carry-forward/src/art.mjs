// Decorative engraving. This is not a plot of observations.
export function engraving(){
  const repeat=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('')
  const f=n=>n.toFixed(2)
  const arcs=repeat(35,i=>{
    const y=(i-17)*6.8,h=Math.sqrt(120*120-y*y)
    return '<path d="M'+f(280-h)+' '+f(213+y)+' Q280 '+f(213+y+Math.sin(i/11)*38-29)+' '+f(280+h)+' '+f(213+y)+'"/>'
  })
  const dots=repeat(142,i=>'<circle cx="'+(32+((i*739)%503))+'" cy="'+(22+((i*i*71+i*31)%397))+'" r="'+(i%5===2?1.1:.65)+'" opacity="'+(.28+i%6/10)+'"/>')
  const waves=repeat(55,i=>{
    const t=i/54, y=200+75*t
    return '<path d="M20 '+f(y)+' C168 '+f(62+290*t)+' 284 '+f(473-225*t)+' 540 '+f(103+72*t)+'" opacity="'+f(.22+Math.cos(i/5)*.14)+'"/>'
  })
  return '<svg aria-hidden="true" viewBox="0 0 560 440"><defs><radialGradient id="glow"><stop stop-color="#dc9e56" stop-opacity=".32"/><stop offset="1" stop-color="#e3af71" stop-opacity="0"/></radialGradient><linearGradient id="thread"><stop stop-color="#a2ebdf"/><stop offset=".46" stop-color="#a2ebdf"/><stop offset=".55" stop-color="#ffce83"/><stop offset="1" stop-color="#ffc77a"/></linearGradient></defs><circle fill="url(#glow)" cx="280" cy="213" r="210"/><g fill="#eed7ae">'+dots+'</g><g fill="none" stroke="#eabe86" stroke-width=".85"><circle cx="280" cy="213" r="164" stroke-dasharray="2 5" opacity=".7"/><circle cx="280" cy="213" r="146" opacity=".35"/><circle cx="280" cy="213" r="120" fill="#201e26"/><g opacity=".65">'+arcs+'</g><ellipse transform="rotate(-31 280 213)" cx="280" cy="213" rx="244" ry="80" opacity=".56"/><path d="M280 22v382M90 213h380" stroke-dasharray="3 6" opacity=".55"/></g><g fill="none" stroke="url(#thread)" stroke-width="1.15">'+waves+'</g><g fill="#f7d89c"><circle cx="280" cy="49" r="5"/><circle cx="280" cy="377" r="3"/><path d="M454 74l4 20 18 4-18 3-4 21-4-21-18-3 18-4z"/></g><circle cx="110" cy="305" r="5" fill="#96cec2"/></svg>'
}
