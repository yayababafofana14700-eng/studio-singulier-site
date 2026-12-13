/* =========================================================================
   RESSOURCES — jauge de lecture, sommaire collant, révélations, compteurs
   -------------------------------------------------------------------------
   Volontairement sans GSAP. La rubrique n'a besoin que de translations et
   d'opacités, que le CSS fait mieux et pour 3 Ko au lieu de 60. Lenis, déjà
   chargé sur toutes les pages, fournit l'inertie du défilement.

   Le script pose html.js-r AVANT tout : c'est cette classe qui autorise le
   CSS à masquer les blocs à révéler. Si le script ne démarre pas — erreur,
   réseau coupé, navigateur ancien — la classe n'existe pas et la page reste
   entièrement lisible. Aucun contenu ne dépend du JavaScript.
   ========================================================================= */
(function(){
  'use strict';

  var doc = document.documentElement;
  var reduit = window.matchMedia &&
               window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var aIO = 'IntersectionObserver' in window;

  if(aIO) doc.classList.add('js-r');

  /* Debloque position:sticky pour le sommaire — voir le commentaire de
     body.r-article dans css/ressources.css. Pose uniquement sur une page
     qui porte un sommaire. */
  if(document.querySelector('[data-r-chapitres]')){
    document.body.classList.add('r-article');
  }

  /* ---------------------------------------------------------------------
     1. JAUGE DE LECTURE
     Rapportée au corps de l'article, pas à la page : une jauge qui compte
     le pied de page ment au lecteur sur ce qu'il lui reste à lire.
     --------------------------------------------------------------------- */
  (function(){
    if(reduit) return;
    var corps = document.querySelector('[data-r-corps]');
    var jauge = document.querySelector('.r-jauge');
    if(!corps || !jauge) return;

    var haut = 0, course = 1, enAttente = false;

    function mesurer(){
      var r = corps.getBoundingClientRect();
      haut = r.top + window.scrollY;
      /* La fin utile est le bas de l'article moins une hauteur de fenêtre :
         au-delà, le lecteur a tout vu même s'il peut encore défiler. */
      course = Math.max(1, corps.offsetHeight - window.innerHeight * .65);
    }

    function peindre(){
      enAttente = false;
      var p = (window.scrollY - haut) / course;
      jauge.style.transform = 'scaleX(' + Math.min(1, Math.max(0, p)) + ')';
    }

    function auScroll(){
      if(enAttente) return;
      enAttente = true;
      requestAnimationFrame(peindre);
    }

    mesurer(); peindre();
    window.addEventListener('scroll', auScroll, { passive:true });
    window.addEventListener('resize', function(){ mesurer(); auScroll(); });
    window.addEventListener('load', function(){ mesurer(); auScroll(); });
  })();

  /* ---------------------------------------------------------------------
     2. SOMMAIRE COLLANT
     Construit depuis les <h2> de l'article : ajouter un chapitre ne demande
     aucune mise à jour manuelle, et le sommaire ne peut pas mentir.
     Un <h2> peut porter data-court="..." pour un libellé d'onglet plus bref
     que le titre lui-même.
     --------------------------------------------------------------------- */
  (function(){
    var hote = document.querySelector('[data-r-chapitres]');
    var corps = document.querySelector('[data-r-corps]');
    if(!hote || !corps) return;

    var titres = [].slice.call(corps.querySelectorAll('h2'));
    /* Sous trois chapitres, un sommaire encombre au lieu d'aider. */
    if(titres.length < 3){ hote.remove(); return; }

    var ol = document.createElement('ol');
    var liens = [];

    titres.forEach(function(h, i){
      if(!h.id){
        h.id = 'ch-' + (i + 1) + '-' + (h.textContent || '')
          .toLowerCase()
          .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '')
          .slice(0, 28);
      }
      var li = document.createElement('li');
      var a  = document.createElement('a');
      a.href = '#' + h.id;
      var num = document.createElement('i');
      num.textContent = (i + 1 < 10 ? '0' : '') + (i + 1);
      a.appendChild(num);
      a.appendChild(document.createTextNode(
        h.getAttribute('data-court') || h.textContent.replace(/\s*[.:]\s*$/, '')
      ));
      li.appendChild(a); ol.appendChild(li);
      liens.push({ a:a, h:h });
    });

    hote.appendChild(ol);
    hote.hidden = false;

    /* Chapitre actif : le dernier titre passé SOUS la barre de sommaire.
       Une ligne proportionnelle (un tiers de la fenêtre) laissait le titre
       suivant s'afficher en grand pendant que l'onglet précédent restait
       allumé. La ligne se cale donc sur le bas du chrome fixe — en-tête plus
       barre — mesuré à chaque passage, parce que la barre change de hauteur
       quand les libellés se replient sur petit écran.
       Un IntersectionObserver seul se tromperait quand deux titres sont
       visibles en même temps. */
    var actif = -1, enAttente = false;

    function situer(){
      enAttente = false;
      var ligne = window.scrollY + hote.getBoundingClientRect().height +
                  (hote.offsetTop - hote.getBoundingClientRect().top >= 0
                     ? parseFloat(getComputedStyle(hote).top) || 0 : 0) + 28;
      var i = 0;
      for(var k = 0; k < liens.length; k++){
        if(liens[k].h.getBoundingClientRect().top + window.scrollY <= ligne) i = k;
        else break;
      }
      if(i === actif) return;
      if(actif >= 0) liens[actif].a.removeAttribute('aria-current');
      actif = i;
      liens[i].a.setAttribute('aria-current', 'true');

      /* Tient l'onglet actif dans le champ quand la barre défile au doigt. */
      if(ol.scrollWidth > ol.clientWidth){
        var a = liens[i].a;
        var dx = a.offsetLeft - ol.scrollLeft;
        if(dx < 40 || dx + a.offsetWidth > ol.clientWidth - 40){
          ol.scrollTo({ left: Math.max(0, a.offsetLeft - 24),
                        behavior: reduit ? 'auto' : 'smooth' });
        }
      }
    }

    function auScroll(){
      if(enAttente) return;
      enAttente = true;
      requestAnimationFrame(situer);
    }

    situer();
    window.addEventListener('scroll', auScroll, { passive:true });
    window.addEventListener('resize', auScroll);
  })();

  /* ---------------------------------------------------------------------
     3. RÉVÉLATIONS
     Le décalage se calcule par groupe de frères : des blocs côte à côte
     entrent en cascade, des blocs empilés entrent chacun à leur tour sans
     accumuler un retard qui finirait par se voir.
     --------------------------------------------------------------------- */
  (function(){
    if(!aIO) return;
    var cibles = [].slice.call(document.querySelectorAll('.r-monte'));
    if(!cibles.length) return;

    if(reduit){
      cibles.forEach(function(el){ el.classList.add('est-vu'); });
      return;
    }

    var rangs = new Map();
    cibles.forEach(function(el){
      var p = el.parentNode;
      var n = rangs.get(p) || 0;
      el.style.setProperty('--d', Math.min(n, 5) * 70 + 'ms');
      rangs.set(p, n + 1);
    });

    var io = new IntersectionObserver(function(entrees){
      entrees.forEach(function(e){
        if(!e.isIntersecting) return;
        e.target.classList.add('est-vu');
        io.unobserve(e.target);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: .08 });

    cibles.forEach(function(el){ io.observe(el); });
  })();

  /* ---------------------------------------------------------------------
     4. COMPTEURS
     <span class="v" data-vers="2282"> compte jusqu'à sa valeur une fois vu.
     Le texte final est écrit dans le HTML : sans JS, le bon chiffre est
     déjà là, et c'est lui que lit un moteur de recherche.
     --------------------------------------------------------------------- */
  (function(){
    if(!aIO || reduit) return;
    var cibles = [].slice.call(document.querySelectorAll('[data-vers]'));
    if(!cibles.length) return;

    var sortie = function(t){ return 1 - Math.pow(1 - t, 4); };

    function compter(el){
      var fin = parseFloat(el.getAttribute('data-vers'));
      if(isNaN(fin)) return;
      var dec = (el.getAttribute('data-dec') | 0);
      var mot = el.getAttribute('data-suffixe') || '';
      var t0 = null, duree = 1100;

      el.style.minWidth = el.getBoundingClientRect().width + 'px';

      function pas(t){
        if(t0 === null) t0 = t;
        var p = Math.min(1, (t - t0) / duree);
        var v = fin * sortie(p);
        el.textContent = (dec ? v.toFixed(dec).replace('.', ',')
                              : Math.round(v).toLocaleString('fr-FR')) + mot;
        if(p < 1) requestAnimationFrame(pas);
        else el.style.minWidth = '';
      }
      requestAnimationFrame(pas);
    }

    var io = new IntersectionObserver(function(entrees){
      entrees.forEach(function(e){
        if(!e.isIntersecting) return;
        compter(e.target);
        io.unobserve(e.target);
      });
    }, { threshold: .5 });

    cibles.forEach(function(el){ io.observe(el); });
  })();

})();
