# SLM app icon, design 2 (chosen by the owner, 22 Dec 2026): the logo on a white disc
# with a gold ring, on a blue-to-crimson background, as a rounded square.
from PIL import Image, ImageDraw, ImageFilter, ImageOps
import numpy as np
src=Image.open('/home/claude/slmkzi/img/icon-512.png').convert('RGB')
g=ImageOps.invert(src.convert('L')).point(lambda v:255 if v>18 else 0)
box=g.getbbox(); cx=(box[0]+box[2])/2; cy=(box[1]+box[3])/2; side=max(box[2]-box[0],box[3]-box[1])
S=1536
def logo_square(pad):
    s=side*(1+pad); l=int(cx-s/2); t=int(cy-s/2)
    c=Image.new('RGB',(int(s),int(s)),'white'); c.paste(src,(-l,-t)); return c
yy,xx=np.mgrid[0:S,0:S]
t=((xx+yy)/(2*S-2))[...,None]
base=np.array([14,28,62])*(1-t)+np.array([38,78,140])*t
d2=((xx-S*0.95)**2+(yy-S*0.02)**2)/(S*0.75)**2
w=np.clip(1-d2,0,1)[...,None]**2*0.75
base=base*(1-w)+np.array([150,26,48])*w
BG=Image.fromarray(base.astype('uint8'))
def design(disc_ratio=0.74, logo_ratio=0.64):
    bg=BG.copy(); c=S/2; r=S*disc_ratio/2
    sh=Image.new('L',(S,S),0); ImageDraw.Draw(sh).ellipse((c-r, c-r+S*0.025, c+r, c+r+S*0.025), fill=150)
    sh=sh.filter(ImageFilter.GaussianBlur(S*0.03))
    bg=Image.composite(Image.new('RGB',(S,S),(4,10,26)), bg, sh)
    d=ImageDraw.Draw(bg); ring=S*0.016
    d.ellipse((c-r-ring, c-r-ring, c+r+ring, c+r+ring), fill=(214,178,96))
    d.ellipse((c-r, c-r, c+r, c+r), fill=(255,255,255))
    lg=logo_square(0.06).resize((int(S*logo_ratio),)*2, Image.LANCZOS)
    m=Image.new('L',lg.size,0); ImageDraw.Draw(m).ellipse((0,0,lg.size[0],lg.size[1]),fill=255)
    bg.paste(lg,(int(c-lg.size[0]/2),int(c-lg.size[1]/2)),m.filter(ImageFilter.GaussianBlur(2)))
    return bg
full=design()
rounded=Image.new('RGBA',(S,S),(0,0,0,0))
mask=Image.new('L',(S,S),0); ImageDraw.Draw(mask).rounded_rectangle((0,0,S-1,S-1),radius=int(S*0.225),fill=255)
rounded.paste(full,(0,0),mask)
out='/home/claude/church-slm/public/churches/slm/app/'
rounded.resize((192,192),Image.LANCZOS).save(out+'icon-192.png')       # any: the rounded square itself
rounded.resize((512,512),Image.LANCZOS).save(out+'icon-512.png')
full.resize((512,512),Image.LANCZOS).save(out+'maskable-512.png')      # the phone rounds it (disc within the safe zone)
full.resize((180,180),Image.LANCZOS).save(out+'apple-touch-icon.png')  # iPhone rounds it
prev=Image.new('RGB',(300,300),(236,240,246)); prev.paste(rounded.resize((240,240),Image.LANCZOS),(30,30),rounded.resize((240,240),Image.LANCZOS))
prev.save('/home/claude/work/icons/chosen.png'); print('ok')
