/*
 * zr_attack.js: the names of the MITRE ATT&CK techniques, so that a list says "PowerShell" next to T1059.001
 *
 * Taken from https://attack.mitre.org/techniques/enterprise/, …/ics/ and …/mobile/ (ATT&CK v20.2, December 2026): 227 techniques and
 * 479 sub-techniques of the Enterprise matrix, 78 and 26 of the ICS matrix, 78 and 47 of the Mobile matrix. The three have no number
 * in common. MITRE's terms of use ask for the two notices below in every copy; the README and the About dialog show them.
 *
 *   (c) 2026 The MITRE Corporation. This work is reproduced and distributed with the permission of The MITRE Corporation.
 *
 *   LICENSE: The MITRE Corporation (MITRE) hereby grants you a non-exclusive, royalty-free license to use ATT&CK(R) for research,
 *   development, and commercial purposes. Any copy you make for such purposes is authorized provided that you reproduce MITRE's
 *   copyright designation and this license in any such copy.
 *
 * To renew the tables, read those pages again and write one line per technique: its number, its name, then |number:name for each
 * sub-technique. An id that is in none of them is called unknown. It may be mistyped, withdrawn or newer than the tables: no guessing.
 */
const ATTACK_VERSION='v20.2';
const ATTACK_NOTICE='© 2026 The MITRE Corporation. This work is reproduced and distributed with the permission of The MITRE Corporation.';
const ATTACK_LICENCE='The MITRE Corporation (MITRE) hereby grants you a non-exclusive, royalty-free license to use ATT&CK® for research, development, and commercial purposes. Any copy you make for such purposes is authorized provided that you reproduce MITRE’s copyright designation and this license in any such copy.';
const ATTACK_TABLE=`1001 Data Obfuscation|1:Junk Data|2:Steganography|3:Protocol or Service Impersonation
1003 OS Credential Dumping|1:LSASS Memory|2:Security Account Manager|3:NTDS|4:LSA Secrets|5:Cached Domain Credentials|6:DCSync|7:Proc Filesystem|8:/etc/passwd and /etc/shadow
1005 Data from Local System
1006 Direct Volume Access
1007 System Service Discovery
1008 Fallback Channels
1010 Application Window Discovery
1011 Exfiltration Over Other Network Medium|1:Exfiltration Over Bluetooth
1012 Query Registry
1014 Rootkit
1016 System Network Configuration Discovery|1:Internet Connection Discovery|2:Wi-Fi Discovery
1018 Remote System Discovery
1020 Automated Exfiltration|1:Traffic Duplication
1021 Remote Services|1:Remote Desktop Protocol|2:SMB/Windows Admin Shares|3:Distributed Component Object Model|4:SSH|5:VNC|6:Windows Remote Management|7:Cloud Services|8:Direct Cloud VM Connections
1025 Data from Removable Media
1027 Obfuscated Files or Information|1:Binary Padding|2:Software Packing|3:Steganography|4:Compile After Delivery|5:Indicator Removal from Tools|6:HTML Smuggling|7:Dynamic API Resolution|8:Stripped Payloads|9:Embedded Payloads|10:Command Obfuscation|11:Fileless Storage|12:LNK Icon Smuggling|13:Encrypted/Encoded File|14:Polymorphic Code|15:Compression|16:Junk Code Insertion|17:SVG Smuggling|18:Invisible Unicode
1029 Scheduled Transfer
1030 Data Transfer Size Limits
1033 System Owner/User Discovery
1036 Masquerading|1:Invalid Code Signature|2:Right-to-Left Override|3:Rename Legitimate Utilities|4:Masquerade Task or Service|5:Match Legitimate Resource Name or Location|6:Space after Filename|7:Double File Extension|8:Masquerade File Type|9:Break Process Trees|10:Masquerade Account Name|11:Overwrite Process Arguments|12:Browser Fingerprint
1037 Boot or Logon Initialization Scripts|1:Logon Script (Windows)|2:Login Hook|3:Network Logon Script|4:RC Scripts|5:Startup Items
1039 Data from Network Shared Drive
1040 Network Sniffing
1041 Exfiltration Over C2 Channel
1046 Network Service Discovery
1047 Windows Management Instrumentation
1048 Exfiltration Over Alternative Protocol|1:Exfiltration Over Symmetric Encrypted Non-C2 Protocol|2:Exfiltration Over Asymmetric Encrypted Non-C2 Protocol|3:Exfiltration Over Unencrypted Non-C2 Protocol
1049 System Network Connections Discovery
1052 Exfiltration Over Physical Medium|1:Exfiltration over USB
1053 Scheduled Task/Job|2:At|3:Cron|5:Scheduled Task|6:Systemd Timers|7:Container Orchestration Job
1055 Process Injection|1:Dynamic-link Library Injection|2:Portable Executable Injection|3:Thread Execution Hijacking|4:Asynchronous Procedure Call|5:Thread Local Storage|8:Ptrace System Calls|9:Proc Memory|11:Extra Window Memory Injection|12:Process Hollowing|13:Process Doppelgänging|14:VDSO Hijacking|15:ListPlanting
1056 Input Capture|1:Keylogging|2:GUI Input Capture|3:Web Portal Capture|4:Credential API Hooking
1057 Process Discovery
1059 Command and Scripting Interpreter|1:PowerShell|2:AppleScript|3:Windows Command Shell|4:Unix Shell|5:Visual Basic|6:Python|7:JavaScript|8:Network Device CLI|9:Cloud API|10:AutoHotKey & AutoIT|11:Lua|12:Hypervisor CLI|13:Container CLI/API
1068 Exploitation for Privilege Escalation
1069 Permission Groups Discovery|1:Local Groups|2:Domain Groups|3:Cloud Groups
1070 Indicator Removal|3:Clear Command History|4:File Deletion|5:Network Share Connection Removal|6:Timestomp|7:Clear Network Connection History and Configurations|8:Clear Mailbox Data|9:Clear Persistence|10:Relocate Malware
1071 Application Layer Protocol|1:Web Protocols|2:File Transfer Protocols|3:Mail Protocols|4:DNS|5:Publish/Subscribe Protocols
1072 Software Deployment Tools
1074 Data Staged|1:Local Data Staging|2:Remote Data Staging
1078 Valid Accounts|1:Default Accounts|2:Domain Accounts|3:Local Accounts|4:Cloud Accounts
1080 Taint Shared Content
1082 System Information Discovery
1083 File and Directory Discovery
1087 Account Discovery|1:Local Account|2:Domain Account|3:Email Account|4:Cloud Account
1090 Proxy|1:Internal Proxy|2:External Proxy|3:Multi-hop Proxy|4:Domain Fronting
1091 Replication Through Removable Media
1092 Communication Through Removable Media
1095 Non-Application Layer Protocol
1098 Account Manipulation|1:Additional Cloud Credentials|2:Additional Email Delegate Permissions|3:Additional Cloud Roles|4:SSH Authorized Keys|5:Device Registration|6:Additional Container Cluster Roles|7:Additional Local or Domain Groups
1102 Web Service|1:Dead Drop Resolver|2:Bidirectional Communication|3:One-Way Communication
1104 Multi-Stage Channels
1105 Ingress Tool Transfer
1106 Native API
1110 Brute Force|1:Password Guessing|2:Password Cracking|3:Password Spraying|4:Credential Stuffing
1111 Multi-Factor Authentication Interception
1112 Modify Registry
1113 Screen Capture
1114 Email Collection|1:Local Email Collection|2:Remote Email Collection|3:Email Forwarding Rule
1115 Clipboard Data
1119 Automated Collection
1120 Peripheral Device Discovery
1123 Audio Capture
1124 System Time Discovery
1125 Video Capture
1127 Trusted Developer Utilities Proxy Execution|1:MSBuild|2:ClickOnce|3:JamPlus
1129 Shared Modules
1132 Data Encoding|1:Standard Encoding|2:Non-Standard Encoding
1133 External Remote Services
1134 Access Token Manipulation|1:Token Impersonation/Theft|2:Create Process with Token|3:Make and Impersonate Token|4:Parent PID Spoofing|5:SID-History Injection
1135 Network Share Discovery
1136 Create Account|1:Local Account|2:Domain Account|3:Cloud Account
1137 Office Application Startup|1:Office Template Macros|2:Office Test|3:Outlook Forms|4:Outlook Home Page|5:Outlook Rules|6:Add-ins
1140 Deobfuscate/Decode Files or Information
1176 Software Extensions|1:Browser Extensions|2:IDE Extensions
1185 Browser Session Hijacking
1187 Forced Authentication
1189 Drive-by Compromise
1190 Exploit Public-Facing Application
1195 Supply Chain Compromise|1:Compromise Software Dependencies and Development Tools|2:Compromise Software Supply Chain|3:Compromise Hardware Supply Chain
1197 BITS Jobs
1199 Trusted Relationship
1200 Hardware Additions
1201 Password Policy Discovery
1202 Indirect Command Execution
1203 Exploitation for Client Execution
1204 User Execution|1:Malicious Link|2:Malicious File|3:Malicious Image|4:Malicious Copy and Paste|5:Malicious Library
1205 Traffic Signaling|1:Port Knocking|2:Socket Filters
1207 Rogue Domain Controller
1210 Exploitation of Remote Services
1211 Exploitation for Stealth
1212 Exploitation for Credential Access
1213 Data from Information Repositories|1:Confluence|2:Sharepoint|3:Code Repositories|4:Customer Relationship Management Software|5:Messaging Applications|6:Databases
1216 System Script Proxy Execution|1:PubPrn|2:SyncAppvPublishingServer
1217 Browser Information Discovery
1218 System Binary Proxy Execution|1:Compiled HTML File|2:Control Panel|3:CMSTP|4:InstallUtil|5:Mshta|7:Msiexec|8:Odbcconf|9:Regsvcs/Regasm|10:Regsvr32|11:Rundll32|12:Verclsid|13:Mavinject|14:MMC|15:Electron Applications
1219 Remote Access Tools|1:IDE Tunneling|2:Remote Desktop Software|3:Remote Access Hardware
1220 XSL Script Processing
1221 Template Injection
1222 File and Directory Permissions Modification|1:Windows Permissions|2:Linux and Mac Permissions
1480 Execution Guardrails|1:Environmental Keying|2:Mutual Exclusion
1482 Domain Trust Discovery
1484 Domain or Tenant Policy Modification|1:Group Policy Modification|2:Trust Modification
1485 Data Destruction|1:Lifecycle-Triggered Deletion
1486 Data Encrypted for Impact
1489 Service Stop
1490 Inhibit System Recovery
1491 Defacement|1:Internal Defacement|2:External Defacement
1495 Firmware Corruption
1496 Resource Hijacking|1:Compute Hijacking|2:Bandwidth Hijacking|3:SMS Pumping|4:Cloud Service Hijacking
1497 Virtualization/Sandbox Evasion|1:System Checks|2:User Activity Based Checks|3:Time Based Checks
1498 Network Denial of Service|1:Direct Network Flood|2:Reflection Amplification
1499 Endpoint Denial of Service|1:OS Exhaustion Flood|2:Service Exhaustion Flood|3:Application Exhaustion Flood|4:Application or System Exploitation
1505 Server Software Component|1:SQL Stored Procedures|2:Transport Agent|3:Web Shell|4:IIS Components|5:Terminal Services DLL|6:vSphere Installation Bundles
1518 Software Discovery|1:Security Software Discovery|2:Backup Software Discovery
1525 Implant Internal Image
1526 Cloud Service Discovery
1528 Steal Application Access Token
1529 System Shutdown/Reboot
1530 Data from Cloud Storage
1531 Account Access Removal
1534 Internal Spearphishing
1535 Unused/Unsupported Cloud Regions
1537 Transfer Data to Cloud Account
1538 Cloud Service Dashboard
1539 Steal Web Session Cookie
1542 Pre-OS Boot|1:System Firmware|2:Component Firmware|3:Bootkit|4:ROMMONkit|5:TFTP Boot
1543 Create or Modify System Process|1:Launch Agent|2:Systemd Service|3:Windows Service|4:Launch Daemon|5:Container Service
1546 Event Triggered Execution|1:Change Default File Association|2:Screensaver|3:Windows Management Instrumentation Event Subscription|4:Unix Shell Configuration Modification|5:Trap|6:LC_LOAD_DYLIB Addition|7:Netsh Helper DLL|8:Accessibility Features|9:AppCert DLLs|10:AppInit DLLs|11:Application Shimming|12:Image File Execution Options Injection|13:PowerShell Profile|14:Emond|15:Component Object Model Hijacking|16:Installer Packages|17:Udev Rules|18:Python Startup Hooks
1547 Boot or Logon Autostart Execution|1:Registry Run Keys / Startup Folder|2:Authentication Package|3:Time Providers|4:Winlogon Helper DLL|5:Security Support Provider|6:Kernel Modules and Extensions|7:Re-opened Applications|8:LSASS Driver|9:Shortcut Modification|10:Port Monitors|12:Print Processors|13:XDG Autostart Entries|14:Active Setup|15:Login Items
1548 Abuse Elevation Control Mechanism|1:Setuid and Setgid|2:Bypass User Account Control|3:Sudo and Sudo Caching|4:Elevated Execution with Prompt|5:Temporary Elevated Cloud Access|6:TCC Manipulation
1550 Use Alternate Authentication Material|1:Application Access Token|2:Pass the Hash|3:Pass the Ticket|4:Web Session Cookie
1552 Unsecured Credentials|1:Credentials In Files|2:Credentials in Registry|3:Shell History|4:Private Keys|5:Cloud Instance Metadata API|6:Group Policy Preferences|7:Container API|8:Chat Messages
1553 Subvert Trust Controls|1:Gatekeeper Bypass|2:Code Signing|3:SIP and Trust Provider Hijacking|4:Install Root Certificate|5:Mark-of-the-Web Bypass|6:Code Signing Policy Modification
1554 Compromise Host Software Binary
1555 Credentials from Password Stores|1:Keychain|2:Securityd Memory|3:Credentials from Web Browsers|4:Windows Credential Manager|5:Password Managers|6:Cloud Secrets Management Stores
1556 Modify Authentication Process|1:Domain Controller Authentication|2:Password Filter DLL|3:Pluggable Authentication Modules|4:Network Device Authentication|5:Reversible Encryption|6:Multi-Factor Authentication|7:Hybrid Identity|8:Network Provider DLL|9:Conditional Access Policies
1557 Adversary-in-the-Middle|1:Name Resolution Poisoning and SMB Relay|2:ARP Cache Poisoning|3:DHCP Spoofing|4:Evil Twin
1558 Steal or Forge Kerberos Tickets|1:Golden Ticket|2:Silver Ticket|3:Kerberoasting|4:AS-REP Roasting|5:Ccache Files
1559 Inter-Process Communication|1:Component Object Model|2:Dynamic Data Exchange|3:XPC Services
1560 Archive Collected Data|1:Archive via Utility|2:Archive via Library|3:Archive via Custom Method
1561 Disk Wipe|1:Disk Content Wipe|2:Disk Structure Wipe
1563 Remote Service Session Hijacking|1:SSH Hijacking|2:RDP Hijacking
1564 Hide Artifacts|1:Hidden Files and Directories|2:Hidden Users|3:Hidden Window|4:NTFS File Attributes|5:Hidden File System|6:Run Virtual Instance|7:VBA Stomping|8:Email Hiding Rules|9:Resource Forking|10:Process Argument Spoofing|11:Ignore Process Interrupts|12:File/Path Exclusions|13:Bind Mounts|14:Extended Attributes
1565 Data Manipulation|1:Stored Data Manipulation|2:Transmitted Data Manipulation|3:Runtime Data Manipulation
1566 Phishing|1:Spearphishing Attachment|2:Spearphishing Link|3:Spearphishing via Service|4:Spearphishing Voice
1567 Exfiltration Over Web Service|1:Exfiltration to Code Repository|2:Exfiltration to Cloud Storage|3:Exfiltration to Text Storage Sites|4:Exfiltration Over Webhook
1568 Dynamic Resolution|1:Fast Flux DNS|2:Domain Generation Algorithms|3:DNS Calculation
1569 System Services|1:Launchctl|2:Service Execution|3:Systemctl
1570 Lateral Tool Transfer
1571 Non-Standard Port
1572 Protocol Tunneling
1573 Encrypted Channel|1:Symmetric Cryptography|2:Asymmetric Cryptography
1574 Hijack Execution Flow|1:DLL|4:Dylib Hijacking|5:Executable Installer File Permissions Weakness|6:Dynamic Linker Hijacking|7:Path Interception by PATH Environment Variable|8:Path Interception by Search Order Hijacking|9:Path Interception by Unquoted Path|10:Services File Permissions Weakness|11:Services Registry Permissions Weakness|12:COR_PROFILER|13:KernelCallbackTable|14:AppDomainManager
1578 Modify Cloud Compute Infrastructure|1:Create Snapshot|2:Create Cloud Instance|3:Delete Cloud Instance|4:Revert Cloud Instance|5:Modify Cloud Compute Configurations
1580 Cloud Infrastructure Discovery
1583 Acquire Infrastructure|1:Domains|2:DNS Server|3:Virtual Private Server|4:Server|5:Botnet|6:Web Services|7:Serverless|8:Malvertising
1584 Compromise Infrastructure|1:Domains|2:DNS Server|3:Virtual Private Server|4:Server|5:Botnet|6:Web Services|7:Serverless|8:Network Devices
1585 Establish Accounts|1:Social Media Accounts|2:Email Accounts|3:Cloud Accounts
1586 Compromise Accounts|1:Social Media Accounts|2:Email Accounts|3:Cloud Accounts
1587 Develop Capabilities|1:Malware|2:Code Signing Certificates|3:Digital Certificates|4:Exploits
1588 Obtain Capabilities|1:Malware|2:Tool|3:Code Signing Certificates|4:Digital Certificates|5:Exploits|6:Vulnerabilities|7:Artificial Intelligence
1589 Gather Victim Identity Information|1:Credentials|2:Email Addresses|3:Employee Names
1590 Gather Victim Network Information|1:Domain Properties|2:DNS|3:Network Trust Dependencies|4:Network Topology|5:IP Addresses|6:Network Security Appliances
1591 Gather Victim Org Information|1:Determine Physical Locations|2:Business Relationships|3:Identify Business Tempo|4:Identify Roles
1592 Gather Victim Host Information|1:Hardware|2:Software|3:Firmware|4:Client Configurations
1593 Search Open Websites/Domains|1:Social Media|2:Search Engines|3:Code Repositories
1594 Search Victim-Owned Websites
1595 Active Scanning|1:Scanning IP Blocks|2:Vulnerability Scanning|3:Wordlist Scanning
1596 Search Open Technical Databases|1:DNS/Passive DNS|2:WHOIS|3:Digital Certificates|4:CDNs|5:Scan Databases
1597 Search Closed Sources|1:Threat Intel Vendors|2:Purchase Technical Data
1598 Phishing for Information|1:Spearphishing Service|2:Spearphishing Attachment|3:Spearphishing Link|4:Spearphishing Voice
1599 Network Boundary Bridging|1:Network Address Translation Traversal
1600 Weaken Encryption|1:Reduce Key Space|2:Disable Crypto Hardware
1601 Modify System Image|1:Patch System Image|2:Downgrade System Image
1602 Data from Configuration Repository|1:SNMP (MIB Dump)|2:Network Device Configuration Dump
1606 Forge Web Credentials|1:Web Cookies|2:SAML Tokens
1608 Stage Capabilities|1:Upload Malware|2:Upload Tool|3:Install Digital Certificate|4:Drive-by Target|5:Link Target|6:SEO Poisoning|7:AI Result Poisoning
1609 Container Administration Command
1610 Deploy Container
1611 Escape to Host
1612 Build Image on Host
1613 Container and Resource Discovery
1614 System Location Discovery|1:System Language Discovery
1615 Group Policy Discovery
1619 Cloud Storage Object Discovery
1620 Reflective Code Loading
1621 Multi-Factor Authentication Request Generation
1622 Debugger Evasion
1647 Plist File Modification
1648 Serverless Execution
1649 Steal or Forge Authentication Certificates
1650 Acquire Access
1651 Cloud Administration Command
1652 Device Driver Discovery
1653 Power Settings
1654 Log Enumeration
1657 Financial Theft
1659 Content Injection
1665 Hide Infrastructure
1666 Modify Cloud Resource Hierarchy
1667 Email Bombing
1668 Exclusive Control
1669 Wi-Fi Networks
1671 Cloud Application Integration
1673 Virtual Machine Discovery
1674 Input Injection
1675 ESXi Administration Command
1677 Poisoned Pipeline Execution
1678 Delay Execution
1679 Selective Exclusion
1680 Local Storage Discovery
1681 Search Threat Vendor Data
1682 Query Public AI Services
1683 Generate Content|1:Written Content|2:Audio-Visual Content
1684 Social Engineering|1:Impersonation|2:Email Spoofing
1685 Disable or Modify Tools|1:Disable or Modify Windows Event Log|2:Disable or Modify Cloud Log|3:Modify or Spoof Tool UI|4:Disable or Modify Linux Audit System Log|5:Clear Windows Event Logs|6:Clear Linux or Mac System Logs|7:Impair Autonomous Defenses
1686 Disable or Modify System Firewall|1:Cloud Firewall|2:Network Device Firewall|3:Windows Host Firewall
1687 Exploitation for Defense Impairment
1688 Safe Mode Boot
1689 Downgrade Attack
1690 Prevent Command History Logging
1696 Anti-Automation Evasion|1:Automate CAPTCHA Completion|2:Avoid CAPTCHA
1697 Steal Application Specific Passwords
1698 Indirect Prompt Injection
1699 Direct Prompt Injection
1700 AI-Enabled Exfiltration`;
// Industrial control systems (PLCs, HMIs, safety systems) and phones have lists of their own, with other numbers.
const ATTACK_ICS=`0800 Activate Firmware Update Mode
0801 Monitor Process State
0802 Automated Collection
0806 Brute Force I/O
0809 Data Destruction
0811 Data from Information Repositories
0813 Denial of Control
0814 Denial of Service
0815 Denial of View
0816 Device Restart/Shutdown
0817 Drive-by Compromise
0819 Exploit Public-Facing Application
0820 Exploitation for Evasion
0821 Modify Controller Tasking
0822 External Remote Services
0823 Graphical User Interface
0826 Loss of Availability
0827 Loss of Control
0828 Loss of Productivity and Revenue
0829 Loss of View
0830 Adversary-in-the-Middle
0831 Manipulation of Control
0832 Manipulation of View
0834 Native API
0835 Manipulate I/O Image
0836 Modify Parameter
0837 Loss of Protection
0838 Modify Alarm Settings
0840 Network Connection Enumeration
0842 Network Sniffing
0843 Program Download|1:Download All|2:Online Edit|3:Program Append
0845 Program Upload
0846 Remote System Discovery|1:Port Scan|2:Broadcast Discovery|3:Multicast Discovery
0847 Replication Through Removable Media
0848 Rogue Master
0849 Masquerading
0851 Rootkit
0852 Screen Capture
0858 Change Operating Mode
0859 Valid Accounts
0860 Wireless Compromise
0861 Point & Tag Identification
0862 Supply Chain Compromise
0863 User Execution
0864 Transient Cyber Asset
0865 Spearphishing Attachment
0866 Exploitation of Remote Services
0867 Lateral Tool Transfer
0868 Detect Operating Mode
0869 Standard Application Layer Protocol|1:DNS|2:Publish/Subscribe Protocols
0871 Execution through API
0872 Indicator Removal on Host
0873 Project File Infection|1:Siemens Project File Format
0874 Hooking
0877 I/O Image
0878 Alarm Suppression
0879 Damage to Property
0880 Loss of Safety
0881 Service Stop
0882 Theft of Operational Information
0883 Internet Accessible Device
0884 Connection Proxy
0885 Commonly Used Port
0886 Remote Services
0887 Wireless Sniffing
0888 Remote System Information Discovery
0889 Modify Program
0890 Exploitation for Privilege Escalation
0892 Change Credential
0893 Data from Local System
0894 System Binary Proxy Execution
0895 Autorun Image
1691 Block Operational Technology Message|1:Command Message|2:Reporting Message
1692 Unauthorized Message|1:Command Message|2:Reporting Message
1693 Modify Firmware|1:System Firmware|2:Module Firmware
1694 Insecure Credentials|1:Default Credentials|2:Hardcoded Credentials
1695 Block Communications|1:Serial COM|2:Ethernet|3:Wi-Fi
1701 Command and Scripting Interpreter|1:PowerShell|2:Windows Command Shell|3:Unix Shell|4:Visual Basic|5:Python|6:JavaScript`;
const ATTACK_MOBILE=`1398 Boot or Logon Initialization Scripts
1404 Exploitation for Privilege Escalation
1406 Obfuscated Files or Information|1:Steganography|2:Software Packing
1407 Download New Code at Runtime
1409 Stored Application Data
1414 Clipboard Data
1417 Input Capture|1:Keylogging|2:GUI Input Capture
1418 Software Discovery|1:Security Software Discovery
1420 File and Directory Discovery
1421 System Network Connections Discovery
1422 System Network Configuration Discovery|1:Internet Connection Discovery|2:Wi-Fi Discovery
1423 Network Service Scanning
1424 Process Discovery
1426 System Information Discovery
1428 Exploitation of Remote Services
1429 Audio Capture
1430 Location Tracking|1:Remote Device Management Services|2:Impersonate SS7 Nodes
1437 Application Layer Protocol|1:Web Protocols
1451 SIM Card Swap
1453 Abuse Accessibility Features
1456 Drive-By Compromise
1458 Replication Through Removable Media
1461 Lockscreen Bypass
1464 Network Denial of Service
1471 Data Encrypted for Impact
1474 Supply Chain Compromise|1:Compromise Software Dependencies and Development Tools|2:Compromise Hardware Supply Chain|3:Compromise Software Supply Chain
1476 Deliver Malicious Application via Other Means
1481 Web Service|1:Dead Drop Resolver|2:Bidirectional Communication|3:One-Way Communication
1509 Non-Standard Port
1512 Video Capture
1513 Screen Capture
1516 Input Injection
1517 Access Notifications
1521 Encrypted Channel|1:Symmetric Cryptography|2:Asymmetric Cryptography|3:SSL Pinning
1532 Archive Collected Data
1533 Data from Local System
1541 Foreground Persistence
1544 Ingress Tool Transfer
1575 Native API
1577 Compromise Application Executable
1582 SMS Control
1603 Scheduled Task/Job
1604 Proxy Through Victim
1616 Call Control
1617 Hooking
1623 Command and Scripting Interpreter|1:Unix Shell
1624 Event Triggered Execution|1:Broadcast Receivers
1625 Hijack Execution Flow|1:System Runtime API Hijacking
1626 Abuse Elevation Control Mechanism|1:Device Administrator Permissions
1627 Execution Guardrails|1:Geofencing
1628 Hide Artifacts|1:Suppress Application Icon|2:User Evasion|3:Conceal Multimedia Files
1629 Impair Defenses|1:Prevent Application Removal|2:Device Lockout|3:Disable or Modify Tools
1630 Indicator Removal on Host|1:Uninstall Malicious Application|2:File Deletion|3:Disguise Root/Jailbreak Indicators
1631 Process Injection|1:Ptrace System Calls
1632 Subvert Trust Controls|1:Code Signing Policy Modification
1633 Virtualization/Sandbox Evasion|1:System Checks
1634 Credentials from Password Store|1:Keychain
1635 Steal Application Access Token|1:URI Hijacking
1636 Protected User Data|1:Calendar Entries|2:Call Log|3:Contact List|4:SMS Messages|5:Accounts
1637 Dynamic Resolution|1:Domain Generation Algorithms
1638 Adversary-in-the-Middle
1639 Exfiltration Over Alternative Protocol|1:Exfiltration Over Unencrypted Non-C2 Protocol
1640 Account Access Removal
1641 Data Manipulation|1:Transmitted Data Manipulation
1642 Endpoint Denial of Service
1643 Generate Traffic from Victim
1644 Out of Band Data
1645 Compromise Client Software Binary
1646 Exfiltration Over C2 Channel
1655 Masquerading|1:Match Legitimate Name or Location
1658 Exploitation for Client Execution
1660 Phishing
1661 Application Versioning
1662 Data Destruction
1663 Remote Access Software
1664 Exploitation for Initial Access
1670 Virtualization Solution
1676 Linked Devices`;
let attackMap_=null;   // read on first use
// The name of a technique, a sub-technique with its parent in front ("Command and Scripting Interpreter: PowerShell"), or '' when
// the tables do not know the id. Many names are in more than one matrix, so the smaller two are named: "Remote Services (ICS)".
function attackName(id){if(!attackMap_){attackMap_=new Map();for(const[T,of]of[[ATTACK_TABLE,''],[ATTACK_ICS,' (ICS)'],[ATTACK_MOBILE,' (Mobile)']])for(const l of T.split('\n')){const[a,...subs]=l.split('|'),t='T'+a.slice(0,4),n=a.slice(5);attackMap_.set(t,n+of);for(const s of subs){const i=s.indexOf(':');attackMap_.set(t+'.'+s.slice(0,i).padStart(3,'0'),n+': '+s.slice(i+1)+of);}}}
  return attackMap_.get(String(id||'').trim().toUpperCase())||'';}
// What is said about an id without a name. All numbers from T0800 on belong to the ICS matrix; some of them have been replaced since
// (T0855 is T1692.001 now), and the link still leads to the technique.
const attackUnknown=id=>/^T08\d\d/i.test(id)?`ICS technique that is no longer in ATT&CK ${ATTACK_VERSION}, or mistyped`:`Unknown: not in ATT&CK ${ATTACK_VERSION}`;
