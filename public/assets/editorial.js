(function(){
  document.documentElement.classList.add('js');
  var els=[].slice.call(document.querySelectorAll('.rv'));
  if(!('IntersectionObserver' in window)){els.forEach(function(e){e.classList.add('in')});return}
  var io=new IntersectionObserver(function(es){es.forEach(function(en){
    if(!en.isIntersecting)return;en.target.classList.add('in');
    [].forEach.call(en.target.querySelectorAll('[data-go]'),function(x){x.classList.add('go')});
    if(en.target.hasAttribute('data-go'))en.target.classList.add('go');
    io.unobserve(en.target)})},{threshold:.15,rootMargin:'0px 0px -6% 0px'});
  els.forEach(function(e){io.observe(e)});
  setTimeout(function(){els.forEach(function(e){if(!e.classList.contains('in')){var r=e.getBoundingClientRect();if(r.top<innerHeight)e.classList.add('in')}})},1200);
})();
