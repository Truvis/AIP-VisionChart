/*
 * a_compat.js: small gaps in older browsers (docs/BROWSERS.md has the tested minimum versions)
 *
 * The floor is set by syntax the whole app uses: optional chaining and ?? (Chrome and Edge 80, Safari 13.1),
 * and regular expressions with the s flag and \p{…} (Firefox 78). A browser older than that cannot read this script at all; then the message in body.html stays
 * and says so. Between the floor and today only what is filled in here, and spacing, was missing.
 */
// Safari 13.1 has no Blob.text() and Blob.arrayBuffer(), which open and write every file.
for(const f of['text','arrayBuffer'])if(!Blob.prototype[f])Blob.prototype[f]=function(){return new Response(this)[f]();};
// Chrome before 84 and Safari before 14.1 ignore "gap" in flexible boxes. app.css then sets margins instead.
{const d=document.createElement('div');d.style.cssText='display:flex;gap:1px;position:absolute;visibility:hidden';d.innerHTML='<i></i><i></i>';document.body.appendChild(d);if(!(d.scrollWidth>=1&&d.offsetWidth>=1))document.documentElement.classList.add('nogap');d.remove();}
