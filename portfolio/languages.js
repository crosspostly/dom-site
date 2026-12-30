/* Native details control remains usable without JavaScript. Escape and outside click close it. */
document.addEventListener("keydown",function(event){if(event.key!=="Escape")return;document.querySelectorAll(".portfolio-langdrop[open]").forEach(function(details){details.removeAttribute("open");details.querySelector("summary")?.focus();event.preventDefault()})});
document.addEventListener("click",function(event){document.querySelectorAll(".portfolio-langdrop[open]").forEach(function(details){if(!details.contains(event.target))details.removeAttribute("open")})});
