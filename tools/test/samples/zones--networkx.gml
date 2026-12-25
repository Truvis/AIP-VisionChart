graph [
  directed 1
  node [
    id 0
    label "App"
    group "LAN"
  ]
  node [
    id 1
    label "DB01"
    group "LAN"
  ]
  node [
    id 2
    label "Internet"
  ]
  node [
    id 3
    label "Mail"
    group "DMZ"
  ]
  node [
    id 4
    label "Proxy"
    group "DMZ"
  ]
  edge [
    source 0
    target 1
    weight 1.5
  ]
  edge [
    source 2
    target 4
    weight 1.5
  ]
  edge [
    source 3
    target 0
    weight 1.5
  ]
  edge [
    source 4
    target 0
    label "port 8080"
    weight 1.5
  ]
]
